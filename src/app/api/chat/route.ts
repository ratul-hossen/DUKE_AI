import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { buildSystemPrompt, loadIdentity, retrieveContext } from "@/lib/rag";
import { searchTavily, shouldSearchWeb, type ChatMode } from "@/lib/search";
import { streamWithFallback, type ChatTurn } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY_CHARS = 2000;

/**
 * Public streaming chat endpoint.
 * - Enforces an in-memory IP rate limit (zero DB writes).
 * - Uses read-only SELECT queries for RAG + Identity.
 * - Streams SSE events: provider, web, sources, token, [DONE].
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec ?? 60) },
      }
    );
  }

  let body: {
    message?: string;
    mode?: ChatMode;
    history?: Array<{ role?: string; content?: string }>;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = (body.message || "").trim();
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return NextResponse.json(
      { error: `Message is too long (max ${MAX_MESSAGE_CHARS} characters).` },
      { status: 413 }
    );
  }

  const mode: ChatMode = body.mode === "general" || body.mode === "realtime" ? body.mode : "auto";

  // Cap conversation history to the last 3 turns (6 messages) to protect the token budget.
  const history: ChatTurn[] = (Array.isArray(body.history) ? body.history : [])
    .slice(-6)
    .filter(
      (h) =>
        (h.role === "user" || h.role === "assistant") &&
        typeof h.content === "string" &&
        h.content.trim().length > 0
    )
    .map((h) => ({
      role: h.role as "user" | "assistant",
      content: String(h.content).slice(0, MAX_HISTORY_CHARS),
    }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const sendEvent = (payload: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        } catch {
          // The client may have disconnected already.
        }
      };

      try {
        // 1. Parallel read-only retrieval: Identity + Hybrid RAG + optional Tavily search.
        const doWeb = shouldSearchWeb(mode, message);
        const [identity, ragChunks, webSearch] = await Promise.all([
          loadIdentity(),
          retrieveContext(message),
          doWeb ? searchTavily(message) : Promise.resolve(null),
        ]);

        if (webSearch) {
          sendEvent({ type: "web", search: webSearch });
        }

        if (ragChunks.length > 0) {
          const uniqueSources = Array.from(
            new Map(
              ragChunks.map((c) => [`${c.source}:${c.heading}`, { source: c.source, heading: c.heading }])
            ).values()
          );
          sendEvent({ type: "sources", sources: uniqueSources });
        }

        const webSummary = webSearch
          ? [
              webSearch.answer ? `Summary: ${webSearch.answer}` : "",
              ...webSearch.results.slice(0, 3).map((r) => `- ${r.title} (${r.url}): ${r.content}`),
            ]
              .filter(Boolean)
              .join("\n")
          : undefined;

        const systemPrompt = buildSystemPrompt(identity, ragChunks, webSummary);

        // 2. Stream from the LLM with the Gemini -> Gemini -> Groq fallback cycle.
        const streamed = await streamWithFallback(
          systemPrompt,
          history,
          message,
          {
            onProvider: (provider, model) => sendEvent({ type: "provider", provider, model }),
            onToken: (text) => sendEvent({ type: "token", text }),
          },
          req.signal
        );

        if (!streamed && !req.signal.aborted) {
          sendEvent({ type: "provider", provider: "System", model: "unavailable" });
          sendEvent({
            type: "token",
            text:
              "Duke AI could not reach a language model right now. Please try again in a minute. " +
              "If you are the administrator, check that GEMINI_API_KEY_1 or GROQ_API_KEY_1 is set.",
          });
        }

        finish();
      } catch {
        sendEvent({
          type: "token",
          text: "Sorry, something went wrong while preparing the answer. Please try again.",
        });
        finish();
      }
    },
    cancel() {
      // The browser aborted the request; the LLM fetch is cancelled via req.signal.
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
