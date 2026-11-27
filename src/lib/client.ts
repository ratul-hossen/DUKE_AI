/**
 * Browser-only client state and localStorage storage helpers.
 * NO session or message data is ever sent to or stored in any database.
 */

export interface SourceRef {
  id?: number;
  source: string;
  heading?: string;
  similarity?: number | null;
  score?: number;
}

export interface WebResult {
  title: string;
  url: string;
  content: string;
  score?: number;
}

export interface WebSearch {
  query: string;
  answer?: string;
  results: WebResult[];
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceRef[];
  web?: WebSearch;
  route?: "general" | "realtime";
  provider?: string;
  model?: string;
  pending?: boolean;
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: UiMessage[];
  createdAt: number;
  updatedAt: number;
}

const SESSIONS_KEY = "duke_ai_sessions";
const ACTIVE_SESSION_KEY = "duke_ai_active_session";

export function loadStoredSessions(): ChatSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveStoredSessions(sessions: ChatSession[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    /* quota or private mode */
  }
}

export function loadActiveSessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) localStorage.setItem(ACTIVE_SESSION_KEY, id);
    else localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {}
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "";
  const key = "duke_ai_client_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = "duke_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(key, id);
  }
  return id;
}

export function loadPref<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const val = localStorage.getItem(`duke_pref_${key}`);
    return val !== null ? (JSON.parse(val) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function savePref<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`duke_pref_${key}`, JSON.stringify(value));
  } catch {}
}
