import { getAvailableKeys, markKeyFailed } from "./keys";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamCallbacks {
  onProvider: (provider: string, model: string) => void;
  onToken: (text: string) => void;
}

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
const GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
];

async function tryGeminiStream(
  key: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks
): Promise<boolean> {
  const contents = [
    ...history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.content }],
    })),
    { role: "user", parts: [{ text: userMessage }] },
  ];

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1200,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    }
  );

  if (!res.ok) {
    if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) {
      markKeyFailed("gemini", key, res.status);
    }
    return false;
  }

  const reader = res.body?.getReader();
  if (!reader) return false;

  callbacks.onProvider("Gemini", model);

  const decoder = new TextDecoder();
  let buffer = "";
  let emittedAny = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          emittedAny = true;
          callbacks.onToken(text);
        }
      } catch {
        // ignore partial JSON chunks
      }
    }
  }

  return emittedAny;
}

async function tryGroqStream(
  key: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks
): Promise<boolean> {
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: userMessage },
  ];

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 1200,
      stream: true,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) {
      markKeyFailed("groq", key, res.status);
    }
    return false;
  }

  const reader = res.body?.getReader();
  if (!reader) return false;

  callbacks.onProvider("Groq", model);

  const decoder = new TextDecoder();
  let buffer = "";
  let emittedAny = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.delta?.content;
        if (text) {
          emittedAny = true;
          callbacks.onToken(text);
        }
      } catch {
        // ignore partial JSON chunks
      }
    }
  }

  return emittedAny;
}

/**
 * Execute streaming chat completion following the required fallback cycle:
 * Gemini -> Gemini -> Groq (rotating keys on 429/401/403/5xx/timeout).
 */
export async function streamWithFallback(
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks
): Promise<boolean> {
  const geminiKeys = getAvailableKeys("gemini");
  const groqKeys = getAvailableKeys("groq");

  // Build ordered attempts in Gemini, Gemini, Groq cycle
  const attempts: Array<() => Promise<boolean>> = [];

  const maxLen = Math.max(Math.ceil(geminiKeys.length / 2), groqKeys.length, 1);
  let gIdx = 0;
  let qIdx = 0;

  for (let round = 0; round < maxLen; round++) {
    // 2x Gemini attempts
    for (let g = 0; g < 2 && gIdx < geminiKeys.length; g++) {
      const key = geminiKeys[gIdx++];
      const model = GEMINI_MODELS[g % GEMINI_MODELS.length];
      attempts.push(() =>
        tryGeminiStream(key, model, systemPrompt, history, userMessage, callbacks).catch(() => {
          markKeyFailed("gemini", key, "timeout");
          return false;
        })
      );
    }

    // 1x Groq attempt
    if (qIdx < groqKeys.length) {
      const key = groqKeys[qIdx++];
      const model = GROQ_MODELS[(qIdx - 1) % GROQ_MODELS.length];
      attempts.push(() =>
        tryGroqStream(key, model, systemPrompt, history, userMessage, callbacks).catch(() => {
          markKeyFailed("groq", key, "timeout");
          return false;
        })
      );
    }
  }

  for (const run of attempts) {
    const ok = await run();
    if (ok) return true;
  }

  return false;
}
