"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChatSession,
  type SourceRef,
  type UiMessage,
  type WebSearch,
  getOrCreateClientId,
  loadActiveSessionId,
  loadStoredSessions,
  saveActiveSessionId,
  saveStoredSessions,
} from "@/lib/client";
import {
  BROWSER_LIMIT_MAX,
  BROWSER_LIMIT_WINDOW_MIN,
  checkBrowserRateLimit,
  formatRetryTime,
} from "@/lib/clientRateLimit";

export type Mode = "auto" | "general" | "realtime";

function newSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function titleFrom(messages: UiMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.content.trim());
  return firstUser ? firstUser.content.trim().slice(0, 40) : "New Conversation";
}

export function useChat() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeWebSearch, setActiveWebSearch] = useState<WebSearch | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const abortController = useRef<AbortController | null>(null);
  const messagesRef = useRef<UiMessage[]>([]);
  const activeSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Initialize from localStorage.
  useEffect(() => {
    const stored = loadStoredSessions();
    setSessions(stored);
    const activeId = loadActiveSessionId();
    if (activeId && stored.some((s) => s.id === activeId)) {
      activeSessionIdRef.current = activeId;
      setActiveSessionId(activeId);
      const current = stored.find((s) => s.id === activeId);
      if (current) setMessages(current.messages);
    }
    setHydrated(true);
  }, []);

  // Persist sessions after hydration (never during the initial read).
  useEffect(() => {
    if (hydrated) saveStoredSessions(sessions);
  }, [sessions, hydrated]);

  useEffect(() => {
    if (hydrated) saveActiveSessionId(activeSessionId);
  }, [activeSessionId, hydrated]);

  /**
   * Write the current message list into the active session, creating one on
   * the first message. The session id is generated outside the state updater
   * so React StrictMode's double-invocation cannot create duplicates.
   */
  const updateCurrentSession = useCallback((newMessages: UiMessage[]) => {
    setMessages(newMessages);

    const sid = activeSessionIdRef.current ?? newSessionId();
    if (!activeSessionIdRef.current) {
      activeSessionIdRef.current = sid;
      setActiveSessionId(sid);
    }
    const now = Date.now();

    setSessions((prev) => {
      const exists = prev.some((session) => session.id === sid);
      if (!exists) {
        return [
          {
            id: sid,
            title: titleFrom(newMessages),
            messages: newMessages,
            createdAt: now,
            updatedAt: now,
          },
          ...prev,
        ];
      }
      return prev.map((session) =>
        session.id === sid
          ? {
              ...session,
              messages: newMessages,
              updatedAt: now,
              title:
                session.title === "New Conversation" && newMessages.length > 0
                  ? titleFrom(newMessages)
                  : session.title,
            }
          : session
      );
    });
  }, []);

  const abort = useCallback(() => {
    if (abortController.current) {
      abortController.current.abort();
      abortController.current = null;
    }
  }, []);

  const startNewChat = useCallback(() => {
    abort();
    setBusy(false);
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setMessages([]);
    setActiveWebSearch(null);
  }, [abort]);

  const selectSession = useCallback(
    (id: string) => {
      abort();
      setBusy(false);
      activeSessionIdRef.current = id;
      setActiveSessionId(id);
      const session = sessions.find((item) => item.id === id);
      if (session) {
        setMessages(session.messages);
        const lastWeb = [...session.messages].reverse().find((m) => m.web)?.web;
        setActiveWebSearch(lastWeb || null);
      }
    },
    [sessions, abort]
  );

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => prev.filter((session) => session.id !== id));
      if (activeSessionIdRef.current === id) {
        abort();
        setBusy(false);
        activeSessionIdRef.current = null;
        setActiveSessionId(null);
        setMessages([]);
        setActiveWebSearch(null);
      }
    },
    [abort]
  );

  const stop = useCallback(() => {
    abort();
    setBusy(false);
    // Keep whatever streamed so far instead of losing a half-finished answer.
    if (messagesRef.current.length > 0) {
      updateCurrentSession(messagesRef.current.map((m) => ({ ...m, pending: false })));
    }
  }, [abort, updateCurrentSession]);

  const send = useCallback(
    async (
      text: string,
      mode: Mode,
      callbacks?: { onToken?: (t: string) => void; onEnd?: () => void }
    ) => {
      const clean = text.trim();
      if (!clean || busy) return;

      const limit = checkBrowserRateLimit();
      if (!limit.allowed) {
        const userMsg: UiMessage = {
          id: "msg_" + Date.now(),
          role: "user",
          content: clean,
          createdAt: Date.now(),
        };
        const noticeMsg: UiMessage = {
          id: "msg_limit_" + Date.now(),
          role: "assistant",
          content: `You've reached this browser's limit of **${BROWSER_LIMIT_MAX} questions per ${BROWSER_LIMIT_WINDOW_MIN} minutes**. Your quota will renew automatically in **${formatRetryTime(limit.retryAfterMs)}** (or you can continue in another browser).`,
          pending: false,
          createdAt: Date.now(),
        };
        updateCurrentSession([...messagesRef.current, userMsg, noticeMsg]);
        return;
      }

      const userMsg: UiMessage = {
        id: "msg_" + Date.now(),
        role: "user",
        content: clean,
        createdAt: Date.now(),
      };

      const assistantMsgId = "msg_asst_" + Date.now();
      const assistantMsg: UiMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        pending: true,
        createdAt: Date.now(),
      };

      const baseMessages = [...messages, userMsg, assistantMsg];
      updateCurrentSession(baseMessages);
      setBusy(true);

      const controller = new AbortController();
      abortController.current = controller;

      let fullAnswer = "";
      let metaWeb: WebSearch | undefined;
      let metaSources: SourceRef[] = [];
      let metaProvider: string | undefined;

      try {
        const clientId = getOrCreateClientId();
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            mode,
            clientId,
            history: messages.slice(-6).map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`Chat API error (${res.status})`);
        }

        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            let nlIndex: number;
            while ((nlIndex = buffer.indexOf("\n")) >= 0) {
              const line = buffer.slice(0, nlIndex).trim();
              buffer = buffer.slice(nlIndex + 1);
              if (!line.startsWith("data:")) continue;

              const jsonStr = line.slice(5).trim();
              if (!jsonStr || jsonStr === "[DONE]") continue;

              try {
                const event = JSON.parse(jsonStr) as {
                  type?: string;
                  text?: string;
                  search?: WebSearch;
                  sources?: SourceRef[];
                  provider?: string;
                  model?: string;
                };

                if (event.type === "token" && typeof event.text === "string") {
                  fullAnswer += event.text;
                  callbacks?.onToken?.(event.text);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: fullAnswer, pending: false }
                        : m
                    )
                  );
                } else if (event.type === "sources" && Array.isArray(event.sources)) {
                  metaSources = event.sources;
                } else if (event.type === "web" && event.search) {
                  metaWeb = event.search;
                  setActiveWebSearch(event.search);
                } else if (event.type === "provider" && event.provider) {
                  metaProvider = `${event.provider} (${event.model ?? ""})`.trim();
                }
              } catch {
                // Ignore malformed keep-alive lines.
              }
            }
          }
        }

        const finalMessages: UiMessage[] = baseMessages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: fullAnswer || "I couldn't generate an answer right now.",
                pending: false,
                sources: metaSources,
                web: metaWeb,
                route: metaWeb ? "realtime" : "general",
                provider: metaProvider,
              }
            : m
        );
        updateCurrentSession(finalMessages);
        callbacks?.onEnd?.();
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name !== "AbortError") {
          const errMsg: UiMessage[] = baseMessages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content:
                    "Sorry, an error occurred while connecting to Duke AI. Please check your network or try again.",
                  pending: false,
                }
              : m
          );
          updateCurrentSession(errMsg);
        }
      } finally {
        setBusy(false);
        abortController.current = null;
      }
    },
    [busy, messages, updateCurrentSession]
  );

  return {
    sessions,
    activeSessionId,
    messages,
    busy,
    activeWebSearch,
    setActiveWebSearch,
    startNewChat,
    selectSession,
    deleteSession,
    send,
    stop,
  };
}
