import type { WebSearch } from "./client";
import { getAvailableKeys, markKeyFailed } from "./keys";

export type ChatMode = "auto" | "general" | "realtime";

const REALTIME_HINTS =
  /\b(latest|news|today|recent|2025|2026|current|deadline|registration open|upcoming|event|announcement|website|link)\b/i;

export function shouldSearchWeb(mode: ChatMode, message: string): boolean {
  if (mode === "general") return false;
  if (mode === "realtime") return true;
  return REALTIME_HINTS.test(message);
}

/**
 * Search the web via Tavily using key rotation & in-memory cooldown.
 */
export async function searchTavily(query: string): Promise<WebSearch | null> {
  const keys = getAvailableKeys("tavily");
  if (keys.length === 0) return null;

  for (const key of keys) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query: `Duke of Edinburgh Award ${query}`,
          search_depth: "basic",
          include_answer: true,
          max_results: 5,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        if (res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500) {
          markKeyFailed("tavily", key, res.status);
        }
        continue;
      }

      const data = (await res.json()) as {
        answer?: string;
        results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
      };

      return {
        query,
        answer: data.answer,
        results: (data.results || []).map((r) => ({
          title: r.title || r.url || "Result",
          url: r.url || "",
          content: r.content || "",
          score: r.score,
        })),
      };
    } catch {
      markKeyFailed("tavily", key, "timeout");
    }
  }

  return null;
}
