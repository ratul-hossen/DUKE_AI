import { getAvailableKeys, markKeyFailed } from "./keys";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamCallbacks {
  onProvider: (provider: string, model: string) => void;
  onToken: (text: string) => void;
}

/**
 * Ordered model lists. Only free-tier models are used (70B is intentionally
 * excluded per the project brief).
 */
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
const GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "llama-3.1-8b-instant",
];

/** Long enough for a full 1000-token answer, short enough for Vercel. */
const STREAM_TIMEOUT_MS = 55_000;

interface SseChunk {
  text?: string;
}

/**
 * Reads a `text/event-stream` body and extracts text with a caller-supplied
 * parser. Returns the number of characters emitted.
 */
async function readSse(
  body: ReadableStream<Uint8Array>,
  parse: (payload: unknown) => string | undefined,
  onToken: (text: string) => void,
  signal?: AbortSignal
): Promise<number> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let emitted = 0;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const text = parse(JSON.parse(payload));
      if (text) {
        emitted += text.length;
        onToken(text);
      }
    } catch {
      // A partial JSON line: ignore and keep the next chunk.
    }
  };

  const abortHandler = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", abortHandler, { once: true });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        handleLine(line);
      }
    }
    // Flush a final line that did not end with a newline.
    if (buffer.trim()) handleLine(buffer);
  } finally {
    signal?.removeEventListener("abort", abortHandler);
  }

  return emitted;
}

async function tryGeminiStream(
  key: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<boolean> {
  const contents = [
    ...history.map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.content }],
    })),
    { role: "user", parts: [{ text: userMessage }] },
  ];

  let res: Response;
  try {
    res = await fetch(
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
        signal: AbortSignal.any([AbortSignal.timeout(STREAM_TIMEOUT_MS), ...(signal ? [signal] : [])]),
      }
    );
  } catch {
    if (!signal?.aborted) markKeyFailed("gemini", key, "timeout");
    return false;
  }

  if (!res.ok) {
    if ([401, 403, 429].includes(res.status) || res.status >= 500) {
      markKeyFailed("gemini", key, res.status);
    }
    return false;
  }

  if (!res.body) return false;

  let announced = false;
  let emitted = 0;

  try {
    await readSse(
      res.body,
      (payload) => {
        const json = payload as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };
        const parts = json.candidates?.[0]?.content?.parts || [];
        return parts
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text)
          .join("");
      },
      (text) => {
        emitted += text.length;
        if (!announced) {
          announced = true;
          callbacks.onProvider("Gemini", model);
        }
        callbacks.onToken(text);
      },
      signal
    );
  } catch {
    // If some text already reached the user, keep it rather than retrying and
    // duplicating the answer. Otherwise let the next provider take over.
    if (emitted > 0) return true;
    if (!signal?.aborted) markKeyFailed("gemini", key, "error");
    return false;
  }

  return emitted > 0;
}

async function tryGroqStream(
  key: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<boolean> {
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: userMessage },
  ];

  let res: Response;
  try {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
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
      signal: AbortSignal.any([AbortSignal.timeout(STREAM_TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
  } catch {
    if (!signal?.aborted) markKeyFailed("groq", key, "timeout");
    return false;
  }

  if (!res.ok) {
    if ([401, 403, 429].includes(res.status) || res.status >= 500) {
      markKeyFailed("groq", key, res.status);
    }
    return false;
  }

  if (!res.body) return false;

  let announced = false;
  let emitted = 0;

  try {
    await readSse(
      res.body,
      (payload) => {
        const json = payload as { choices?: Array<{ delta?: { content?: string } }> };
        return json.choices?.[0]?.delta?.content;
      },
      (text) => {
        emitted += text.length;
        if (!announced) {
          announced = true;
          callbacks.onProvider("Groq", model);
        }
        callbacks.onToken(text);
      },
      signal
    );
  } catch {
    if (emitted > 0) return true;
    if (!signal?.aborted) markKeyFailed("groq", key, "error");
    return false;
  }

  return emitted > 0;
}

/**
 * Execute streaming chat completion following the required fallback cycle:
 * Gemini -> Gemini -> Groq (rotating keys on 429/401/403/5xx/timeout).
 */
export async function streamWithFallback(
  systemPrompt: string,
  history: ChatTurn[],
  userMessage: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<boolean> {
  const geminiKeys = getAvailableKeys("gemini");
  const groqKeys = getAvailableKeys("groq");

  const attempts: Array<() => Promise<boolean>> = [];
  const maxRounds = Math.max(Math.ceil(geminiKeys.length / 2), groqKeys.length, 1);

  let gIdx = 0;
  let qIdx = 0;

  for (let round = 0; round < maxRounds; round++) {
    // Two Gemini attempts, then one Groq attempt.
    for (let g = 0; g < 2 && gIdx < geminiKeys.length; g++) {
      const key = geminiKeys[gIdx];
      const model = GEMINI_MODELS[gIdx % GEMINI_MODELS.length];
      gIdx++;
      attempts.push(() =>
        tryGeminiStream(key, model, systemPrompt, history, userMessage, callbacks, signal)
      );
    }

    if (qIdx < groqKeys.length) {
      const key = groqKeys[qIdx];
      const model = GROQ_MODELS[qIdx % GROQ_MODELS.length];
      qIdx++;
      attempts.push(() =>
        tryGroqStream(key, model, systemPrompt, history, userMessage, callbacks, signal)
      );
    }
  }

  for (const run of attempts) {
    if (signal?.aborted) return false;
    const ok = await run();
    if (ok) return true;
  }

  return false;
}

export type { SseChunk };
