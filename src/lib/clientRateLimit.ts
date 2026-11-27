/**
 * Browser-level sliding-window rate limiter (localStorage only, zero DB/server usage).
 * Each browser maintains its own independent quota.
 */

const STORAGE_KEY = "duke_ai_rate_limit";
export const BROWSER_LIMIT_MAX = 40;
export const BROWSER_LIMIT_WINDOW_MIN = 15;
export const BROWSER_LIMIT_WINDOW_MS = BROWSER_LIMIT_WINDOW_MIN * 60_000; // 15 minutes

export function checkBrowserRateLimit(): {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
} {
  if (typeof window === "undefined") {
    return { allowed: true, remaining: BROWSER_LIMIT_MAX, retryAfterMs: 0 };
  }

  const now = Date.now();
  const cutoff = now - BROWSER_LIMIT_WINDOW_MS;
  let timestamps: number[] = [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        timestamps = parsed.filter((t): t is number => typeof t === "number" && t > cutoff);
      }
    }
  } catch {
    timestamps = [];
  }

  if (timestamps.length >= BROWSER_LIMIT_MAX) {
    const oldest = timestamps[0];
    const retryAfterMs = Math.max(1000, oldest + BROWSER_LIMIT_WINDOW_MS - now);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(timestamps));
    } catch {}
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  timestamps.push(now);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(timestamps));
  } catch {}

  return {
    allowed: true,
    remaining: Math.max(0, BROWSER_LIMIT_MAX - timestamps.length),
    retryAfterMs: 0,
  };
}

export function formatRetryTime(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins <= 0) return `${secs}s`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}
