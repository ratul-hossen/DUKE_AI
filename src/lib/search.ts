import type { WebSearch } from "./client";
import { getAvailableKeys, markKeyFailed } from "./keys";

export type ChatMode = "auto" | "general" | "realtime";

const REALTIME_HINTS =
  /\b(latest|news|today|recent|current|currently|deadline|registration open|upcoming|event|announcement|website|official site|link|2025|2026|2027)\b/i;

export function shouldSearchWeb(mode: ChatMode, message: string): boolean {
  if (mode === "general") return false;
  if (mode === "realtime") return true;
  return REALTIME_HINTS.test(message);
}

interface CacheEntry {
  at: number;
  value: WebSearch;
}

const CACHE_TTL_MS = 5 * 60_000;
const cache = new Map<string, CacheEntry>();

function readCache(key: string): WebSearch | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function writeCache(key: string, value: WebSearch) {
  if (cache.size > 200) {
    const cutoff = Date.now() - CACHE_TTL_MS;
    for (const [k, entry] of cache) {
      if (entry.at < cutoff) cache.delete(k);
    }
  }
  cache.set(key, { at: Date.now(), value });
}

/**
 * Search the web via Tavily using key rotation & in-memory cooldown.
 * Results are cached for five minutes to protect the free-tier quota.
 */
export async function searchTavily(query: string): Promise<WebSearch | null> {
  const cleanQuery = query.trim().slice(0, 400);
  if (!cleanQuery) return null;

  const cacheKey = cleanQuery.toLowerCase();
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const keys = getAvailableKeys("tavily");
  if (keys.length === 0) return null;

  // Ensure ambiguous queries like "Duke programme" search for DofE rather than Duke Energy/University.
  const hasDofEContext = /\b(edinburgh|dofe|deabd|dea bd)\b/i.test(cleanQuery);
  const tavilyQuery = hasDofEContext
    ? cleanQuery
    : `"Duke of Edinburgh's Award" ${cleanQuery}`;

  for (const key of keys) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query: tavilyQuery,
          search_depth: "basic",
          include_answer: true,
          max_results: 5,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        if ([401, 403, 429].includes(res.status) || res.status >= 500) {
          markKeyFailed("tavily", key, res.status);
        }
        continue;
      }

      const data = (await res.json()) as {
        answer?: string;
        results?: Array<{ title?: string; url?: string; content?: string; score?: number }>;
      };

      const value: WebSearch = {
        query: cleanQuery,
        answer: data.answer,
        results: (data.results || []).map((r) => ({
          title: r.title || r.url || "Result",
          url: r.url || "",
          content: r.content || "",
          score: r.score,
        })),
      };

      writeCache(cacheKey, value);
      return value;
    } catch {
      markKeyFailed("tavily", key, "timeout");
    }
  }

  return null;
}
