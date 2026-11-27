import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";
import { buildSystemPrompt, loadIdentity, retrieveContext } from "@/lib/rag";
import { searchTavily, shouldSearchWeb, type ChatMode } from "@/lib/search";
import { streamWithFallback, type ChatTurn } from "@/lib/llm";

export const runtime = "nodejs";

/**
 * Public streaming chat endpoint.
 * - Enforces in-memory IP rate limit (zero DB writes).
 * - Uses read-only SELECT queries for RAG + Identity.
 * - Streams SSE events: provider, web, sources, token, [DONE].
 */
export async function POST(req: Request) {
  try {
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

    const body = (await req.json()) as {
      message?: string;
      mode?: ChatMode;
      history?: Array<{ role?: string; content?: string }>;
    };

    const message = (body.message || "").trim();
    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const mode: ChatMode =
      body.mode === "general" || body.mode === "realtime" ? body.mode : "auto";

    // Cap conversation history to last 3 turns (6 messages) to protect token budget
    const history: ChatTurn[] = (Array.isArray(body.history) ? body.history : [])
      .slice(-6)
      .filter((h) => (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
      .map((h) => ({
        role: h.role as "user" | "assistant",
        content: String(h.content).slice(0, 1200),
      }));

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (payload: unknown) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          // 1. Parallel read-only retrieval: Identity + Hybrid RAG + optional Tavily Web Search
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

          // 2. Stream from LLM with Gemini -> Gemini -> Groq fallback
          const streamed = await streamWithFallback(systemPrompt, history, message, {
            onProvider: (provider, model) => sendEvent({ type: "provider", provider, model }),
            onToken: (text) => sendEvent({ type: "token", text }),
          });

          if (!streamed) {
            sendEvent({
              type: "provider",
              provider: "System",
              model: "fallback-notice",
            });
            sendEvent({
              type: "token",
              text: "Duke AI could not reach an LLM provider right now. Please ensure `GEMINI_API_KEY` or `GROQ_API_KEY` is configured in `.env.local` (and `DATABASE_URL` is migrated/seeded for knowledge base answers).",
            });
          }

          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Unexpected error";
          sendEvent({ type: "token", text: `Sorry, an error occurred: ${msg}` });
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bad request";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
