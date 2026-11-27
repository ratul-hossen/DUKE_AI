"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChatSession,
  type UiMessage,
  type WebSearch,
  getOrCreateClientId,
  loadActiveSessionId,
  loadStoredSessions,
  saveActiveSessionId,
  saveStoredSessions,
} from "@/lib/client";

export type Mode = "auto" | "general" | "realtime";

export function useChat() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [activeWebSearch, setActiveWebSearch] = useState<WebSearch | null>(null);
  const abortController = useRef<AbortController | null>(null);

  // Initialize from localStorage
  useEffect(() => {
    const stored = loadStoredSessions();
    setSessions(stored);
    const activeId = loadActiveSessionId();
    if (activeId && stored.some((s) => s.id === activeId)) {
      setActiveSessionId(activeId);
      const curr = stored.find((s) => s.id === activeId);
      if (curr) setMessages(curr.messages);
    }
  }, []);

  // Sync messages back to active session in localStorage
  const updateCurrentSession = useCallback(
    (newMessages: UiMessage[]) => {
      setMessages(newMessages);
      setSessions((prev) => {
        let sid = activeSessionId;
        let updated: ChatSession[];
        const now = Date.now();

        if (!sid || !prev.some((s) => s.id === sid)) {
          sid = "session_" + Date.now();
          setActiveSessionId(sid);
          saveActiveSessionId(sid);
          const firstUserMsg = newMessages.find((m) => m.role === "user");
          const title = firstUserMsg ? firstUserMsg.content.slice(0, 36) : "New Conversation";
          const newSession: ChatSession = {
            id: sid,
            title,
            messages: newMessages,
            createdAt: now,
            updatedAt: now,
          };
          updated = [newSession, ...prev];
        } else {
          updated = prev.map((s) =>
            s.id === sid
              ? {
                  ...s,
                  messages: newMessages,
                  updatedAt: now,
                  title:
                    s.title === "New Conversation" && newMessages.length > 0
                      ? newMessages[0].content.slice(0, 36)
                      : s.title,
                }
              : s
          );
        }

        saveStoredSessions(updated);
        return updated;
      });
    },
    [activeSessionId]
  );

  const startNewChat = useCallback(() => {
    if (abortController.current) {
      abortController.current.abort();
      abortController.current = null;
    }
    setBusy(false);
    setActiveSessionId(null);
    saveActiveSessionId(null);
    setMessages([]);
    setActiveWebSearch(null);
  }, []);

  const selectSession = useCallback(
    (id: string) => {
      if (abortController.current) {
        abortController.current.abort();
        abortController.current = null;
      }
      setBusy(false);
      setActiveSessionId(id);
      saveActiveSessionId(id);
      const s = sessions.find((item) => item.id === id);
      if (s) {
        setMessages(s.messages);
        const lastWeb = [...s.messages].reverse().find((m) => m.web)?.web;
        setActiveWebSearch(lastWeb || null);
      }
    },
    [sessions]
  );

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== id);
        saveStoredSessions(next);
        return next;
      });
      if (activeSessionId === id) {
        startNewChat();
      }
    },
    [activeSessionId, startNewChat]
  );

  const stop = useCallback(() => {
    if (abortController.current) {
      abortController.current.abort();
      abortController.current = null;
    }
    setBusy(false);
  }, []);

  const send = useCallback(
    async (
      text: string,
      mode: Mode,
      callbacks?: { onToken?: (t: string) => void; onEnd?: () => void }
    ) => {
      const clean = text.trim();
      if (!clean || busy) return;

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

      const updated = [...messages, userMsg, assistantMsg];
      updateCurrentSession(updated);
      setBusy(true);

      const controller = new AbortController();
      abortController.current = controller;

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
        let fullAnswer = "";
        let metaWeb: WebSearch | undefined;
        let metaSources: any[] = [];
        let metaProvider: string | undefined;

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
              if (jsonStr === "[DONE]") break;

              try {
                const event = JSON.parse(jsonStr);
                if (event.type === "token") {
                  fullAnswer += event.text;
                  callbacks?.onToken?.(event.text);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: fullAnswer, pending: false }
                        : m
                    )
                  );
                } else if (event.type === "sources") {
                  metaSources = event.sources;
                } else if (event.type === "web") {
                  metaWeb = event.search;
                  setActiveWebSearch(event.search);
                } else if (event.type === "provider") {
                  metaProvider = `${event.provider} (${event.model})`;
                }
              } catch {}
            }
          }
        }

        // Final message update
        const finalMessages: UiMessage[] = updated.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: fullAnswer || "I couldn't generate an answer right now.",
                pending: false,
                sources: metaSources,
                web: metaWeb,
                provider: metaProvider,
              }
            : m
        );
        updateCurrentSession(finalMessages);
        callbacks?.onEnd?.();
      } catch (err: any) {
        if (err.name !== "AbortError") {
          const errMsg: UiMessage[] = updated.map((m) =>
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
