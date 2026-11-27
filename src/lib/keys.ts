/**
 * Unlimited API key pool parser & in-memory cooldown manager.
 * Supports base key (e.g. GEMINI_API_KEY) + numbered keys (GEMINI_API_KEY_1, GEMINI_API_KEY_2, ...).
 * Cooldown state lives strictly in process memory (never written to DB).
 */

export type ProviderKind = "gemini" | "groq" | "tavily";

const PLACEHOLDER_MARKERS = ["your_", "placeholder", "example", "xxx"];

function isPlaceholder(val: string | undefined): boolean {
  if (!val || !val.trim()) return true;
  const lower = val.toLowerCase();
  return PLACEHOLDER_MARKERS.some((m) => lower.includes(m));
}

export function parseKeyPool(prefix: "GEMINI_API_KEY" | "GROQ_API_KEY" | "TAVILY_API_KEY"): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string | undefined) => {
    if (!raw || isPlaceholder(raw)) return;
    // Allow comma / newline separated values in a single variable, which is
    // convenient for Vercel's env-var UI.
    for (const part of raw.split(/[,\n]/)) {
      const trimmed = part.trim();
      if (!trimmed || isPlaceholder(trimmed) || seen.has(trimmed)) continue;
      seen.add(trimmed);
      keys.push(trimmed);
    }
  };

  add(process.env[prefix]);

  // Scan all numbered keys without an arbitrary upper cap
  const numbered: Array<{ idx: number; val: string }> = [];
  const re = new RegExp(`^${prefix}_(\\d+)$`);
  for (const [k, v] of Object.entries(process.env)) {
    const m = re.exec(k);
    if (m && v && !isPlaceholder(v)) {
      numbered.push({ idx: Number(m[1]), val: v.trim() });
    }
  }
  numbered.sort((a, b) => a.idx - b.idx);
  for (const item of numbered) add(item.val);

  return keys;
}

interface CooldownEntry {
  until: number;
  reason: string;
}

// In-memory cooldown map keyed by `${provider}:${key}`
const cooldowns = new Map<string, CooldownEntry>();
// Round-robin cursor per provider
const cursors: Record<ProviderKind, number> = { gemini: 0, groq: 0, tavily: 0 };

function envPrefix(p: ProviderKind) {
  if (p === "gemini") return "GEMINI_API_KEY";
  if (p === "groq") return "GROQ_API_KEY";
  return "TAVILY_API_KEY";
}

export function markKeyFailed(provider: ProviderKind, key: string, status: number | "timeout" | "error", reason?: string) {
  const now = Date.now();
  // 401/403 -> 15 min cooldown; 429 / 5xx / timeout -> 60s cooldown
  const durationMs = status === 401 || status === 403 ? 15 * 60_000 : 60_000;
  cooldowns.set(`${provider}:${key}`, {
    until: now + durationMs,
    reason: reason || `HTTP ${status}`,
  });

  // Keep the map bounded in a long-lived process.
  if (cooldowns.size > 2000) {
    for (const [k, entry] of cooldowns) {
      if (entry.until <= now) cooldowns.delete(k);
    }
  }
}

export function getAvailableKeys(provider: ProviderKind): string[] {
  const all = parseKeyPool(envPrefix(provider));
  if (all.length === 0) return [];
  const now = Date.now();
  const ready = all.filter((k) => {
    const cd = cooldowns.get(`${provider}:${k}`);
    if (!cd) return true;
    if (now >= cd.until) {
      cooldowns.delete(`${provider}:${k}`);
      return true;
    }
    return false;
  });

  // Rotate starting point for even distribution
  const pool = ready.length > 0 ? ready : all;
  const start = cursors[provider] % pool.length;
  cursors[provider] = (start + 1) % pool.length;
  return [...pool.slice(start), ...pool.slice(0, start)];
}

export interface KeyPoolSummary {
  provider: ProviderKind;
  total: number;
  available: number;
  coolingDown: number;
}

export function getKeyPoolSummary(): KeyPoolSummary[] {
  const now = Date.now();
  return (["gemini", "groq", "tavily"] as ProviderKind[]).map((provider) => {
    const all = parseKeyPool(envPrefix(provider));
    let cooling = 0;
    for (const k of all) {
      const cd = cooldowns.get(`${provider}:${k}`);
      if (cd && now < cd.until) cooling++;
    }
    return {
      provider,
      total: all.length,
      available: all.length - cooling,
      coolingDown: cooling,
    };
  });
}

/**
 * Live model verification via /models endpoint (never guessed from memory).
 * Returns verified active models or null if no keys are configured.
 */
export async function verifyLiveModels(): Promise<{
  gemini: string[];
  groq: string[];
}> {
  const result = { gemini: [] as string[], groq: [] as string[] };

  const geminiKeys = getAvailableKeys("gemini");
  if (geminiKeys.length > 0) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKeys[0])}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) {
        const data = (await res.json()) as { models?: Array<{ name: string; supportedGenerationMethods?: string[] }> };
        result.gemini = (data.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
          .map((m) => m.name.replace(/^models\//, ""))
          .filter(
            (name) =>
              /^gemini-(2\.5|2\.0|3)/.test(name) &&
              !/tts|image|embedding|aqa|thinking-exp|native-audio/.test(name)
          );
      }
    } catch {
      // ignore network/timeout
    }
  }

  const groqKeys = getAvailableKeys("groq");
  if (groqKeys.length > 0) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${groqKeys[0]}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ id: string; active?: boolean }> };
        result.groq = (data.data || [])
          .filter((m) => m.active !== false)
          .map((m) => m.id)
          .filter((id) => {
            // Per project decision: gpt-oss 120B, gpt-oss 20B, and free Llama (excluding 70B)
            if (/70b/i.test(id)) return false;
            return (
              id === "openai/gpt-oss-120b" ||
              id === "openai/gpt-oss-20b" ||
              /^meta-llama\/llama-4/i.test(id) ||
              /^meta-llama\/llama-3\.[123]-(8b|3b|1b)/i.test(id) ||
              /^llama-3\.[123]-(8b|3b|1b|instant)/i.test(id)
            );
          });
      }
    } catch {
      // ignore network/timeout
    }
  }

  return result;
}
