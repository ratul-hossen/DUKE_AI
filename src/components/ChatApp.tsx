"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ChatSession,
  loadPref,
  loadStoredSessions,
  savePref,
} from "@/lib/client";
import type { Branding } from "@/lib/settings";
import { useSettings } from "@/lib/settingsContext";
import { thinkingSound } from "@/lib/sound";
import { Avatar, AvatarMark } from "./Avatar";
import type { AvatarState } from "./Eagle3D";
import {
  IconArrowUp,
  IconChevronRight,
  IconCompose,
  IconGear,
  IconMic,
  IconSidebar,
  IconStop,
  IconTrash,
  IconWave,
} from "./icons";
import { Message } from "./Message";
import { SearchResultsPanel } from "./SearchResultsPanel";
import { SettingsModal } from "./SettingsModal";
import { Segmented, Toggle } from "./ui";
import { useIsMobile } from "@/lib/useIsMobile";
import { useDragResize } from "@/lib/useDragResize";
import { useChat, type Mode } from "./useChat";
import { SentenceBuffer, useSpeechInput, useSpeechOutput } from "./useVoice";
import { VoiceOverlay } from "./VoiceOverlay";
import { onAccent } from "@/lib/color";

const SUGGESTIONS = [
  "What is The Duke of Edinburgh's Award?",
  "What are the Bronze Award requirements?",
  "Tell me about the Adventurous Journey section",
  "How does DIU's DSA support DofE participants?",
];

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "Searches the web only when the question needs live info" },
  { id: "general", label: "Knowledge", hint: "Knowledge base only, no web search" },
  { id: "realtime", label: "Web", hint: "Always search the web" },
];

export function ChatApp({
  branding,
  greeting,
}: {
  branding: Branding;
  greeting: string;
}) {
  const { settings, loaded: settingsLoaded } = useSettings();
  const isMobile = useIsMobile();

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const [sidebar, setSidebar] = useState(false); // phones: drawer is open
  const [collapsed, setCollapsed] = useState(false); // larger screens: sidebar folded
  const [lang, setLang] = useState("en-US");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [voiceOverlayOpen, setVoiceOverlayOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const textarea = useRef<HTMLTextAreaElement>(null);

  // ── Resizable panels (desktop only) ──────────────────────────────
  const sidebarResize = useDragResize({
    storageKey: "duke_sidebar_width",
    defaultWidth: 272,
    minWidth: 200,
    maxWidth: 400,
    handleSide: "right",
  });
  const searchResize = useDragResize({
    storageKey: "duke_search_width",
    defaultWidth: 380,
    minWidth: 280,
    maxWidth: 560,
    handleSide: "left",
  });

  const mic = useSpeechInput(lang, {
    onPiece: (piece) => {
      setInput((prev) => (prev ? `${prev} ${piece}` : piece));
    },
    onTurnEnd: (transcript) => {
      void sendVoiceTurn(transcript);
    },
  });
  const voice = useSpeechOutput();
  const sendVoiceTurnRef = useRef<(text: string) => void>(() => {});
  const sendVoiceTurn = (text: string) => sendVoiceTurnRef.current(text);
  const voiceTurnActive = useRef(false);

  // Apply the admin-configured accent colour to the live document.
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", branding.accent);
    document.documentElement.style.setProperty("--on-accent", onAccent(branding.accent));
  }, [branding.accent]);

  // Register lightweight service worker so mobile browsers offer "Install app".
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Load localStorage sessions
  const refreshSessions = useCallback(() => {
    const list = loadStoredSessions();
    setSessions(list);
  }, []);

  useEffect(() => {
    refreshSessions();
    setMode(loadPref<Mode>("mode", "auto"));
    setLang(loadPref("lang", "en-US"));
    setAutoSpeak(loadPref("autoSpeak", false));
    setCollapsed(loadPref("sidebarCollapsed", false));
  }, [refreshSessions]);

  const onFinish = useCallback(() => {
    refreshSessions();
  }, [refreshSessions]);

  const chat = useChat();
  const {
    messages,
    activeSessionId: sessionId,
    busy,
    activeWebSearch,
    setActiveWebSearch,
    startNewChat,
    selectSession,
    deleteSession: removeSession,
    send: sendChat,
    stop: stopChat,
  } = chat;

  // Manage Thinking Sound effect based on setting and busy state
  useEffect(() => {
    if (settings.thinkingSound && busy) {
      thinkingSound.start();
    } else {
      thinkingSound.stop();
    }
    return () => {
      thinkingSound.stop();
    };
  }, [settings.thinkingSound, busy]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Auto-open search panel only when setting is enabled
  useEffect(() => {
    if (activeWebSearch && settings.autoOpenSearch) {
      setIsSearchOpen(true);
    }
  }, [activeWebSearch, settings.autoOpenSearch]);

  const send = useCallback(
    async (text: string, opts: { speak?: boolean } = {}) => {
      const clean = text.trim();
      if (!clean || busy) return;
      setInput("");
      stickToBottom.current = true;
      voice.cancel();

      const speak = opts.speak ?? autoSpeak;
      if (speak) voice.unlock();
      const sentences = new SentenceBuffer((s) => speak && voice.enqueue(s));

      await sendChat(clean, mode, {
        onToken: (t) => {
          thinkingSound.stop(); // Stop thinking sound on first token
          sentences.push(t);
        },
        onEnd: () => {
          thinkingSound.stop();
          sentences.flush();
          onFinish();
        },
      });
    },
    [busy, autoSpeak, voice, sendChat, mode, onFinish]
  );

  useEffect(() => {
    sendVoiceTurnRef.current = (transcript: string) => {
      voiceTurnActive.current = true;
      void send(transcript, { speak: true });
    };
  }, [send]);

  // Hands-free conversation loop: once Duke AI finishes speaking in VoiceOverlay,
  // automatically start listening again so it feels like a natural live call.
  useEffect(() => {
    if (!voiceOverlayOpen) {
      voiceTurnActive.current = false;
      return;
    }
    if (voiceTurnActive.current && !busy && !voice.speaking && !mic.listening && !mic.error) {
      voiceTurnActive.current = false;
      const timer = setTimeout(() => {
        void mic.start("conversation");
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [voiceOverlayOpen, busy, voice.speaking, mic]);

  const stop = () => {
    thinkingSound.stop();
    stopChat();
    voice.cancel();
  };

  const submit = () => {
    void send(input);
  };

  const toggleSidebar = () => {
    if (!window.matchMedia("(min-width: 768px)").matches) return setSidebar((v) => !v);
    setCollapsed((v) => {
      savePref("sidebarCollapsed", !v);
      return !v;
    });
  };

  const openSession = (id: string) => {
    stop();
    setSidebar(false);
    selectSession(id);
  };

  const newChat = () => {
    stop();
    startNewChat();
    setSidebar(false);
    textarea.current?.focus();
  };

  const handleDeleteSession = (id: string) => {
    removeSession(id);
    refreshSessions();
  };

  const dictate = async () => {
    if (mic.listening) return mic.stop();
    await mic.start("dictate");
  };

  const avatarState: AvatarState = mic.listening
    ? "listening"
    : voice.speaking
    ? "speaking"
    : busy
    ? "thinking"
    : "idle";

  const empty = messages.length === 0;
  const [headline, ...rest] = greeting.split(/(?<=[.!?])\s+/);
  const subline = rest.join(" ");

  // Whether sidebar should be displayed based on Show chat history sidebar setting
  const showSidebar = !settingsLoaded || settings.showSidebar;

  // Mode switcher (Auto / Knowledge / Web): always visible on desktop;
  // on mobile it fades out once a conversation has started, and reappears on new chat.
  const showModeSwitch = !isMobile || empty;

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-ink">
      {/* ── Left Sidebar Drawer / Collapsible (Mercy layout) ── */}
      {showSidebar && (
        <>
          <div
            className={`fixed inset-0 z-30 bg-black/40 backdrop-blur-sm transition-opacity duration-300 md:hidden ${
              sidebar ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            onClick={() => setSidebar(false)}
          />
          <aside
            className={`material fixed inset-y-0 left-0 z-40 w-[272px] overflow-hidden border-r border-line transition-[transform,width] duration-500 ease-[var(--ease)] md:static md:translate-x-0 ${
              sidebar ? "translate-x-0" : "-translate-x-full"
            } ${collapsed ? "md:w-0 md:border-r-0" : ""}`}
            style={
              collapsed || isMobile
                ? undefined
                : { width: `${sidebarResize.width}px` }
            }
          >
            <div
              className={`relative flex h-full flex-col transition-opacity duration-300 ${
                collapsed ? "md:pointer-events-none md:opacity-0" : ""
              }`}
              style={isMobile ? { width: "272px" } : { width: `${sidebarResize.width}px` }}
              inert={collapsed && !sidebar ? true : undefined}
            >
              {/* Drag handle — right edge, desktop only */}
              <div {...sidebarResize.handleProps} />
              {/* Header */}
              <div className="flex items-center gap-2.5 px-4 pb-4 pt-[max(env(safe-area-inset-top),20px)]">
                <AvatarMark branding={branding} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[15px] font-semibold leading-tight">{branding.name}</div>
                  <div className="truncate text-[12px] text-muted">{branding.tagline}</div>
                </div>
                <button
                  className="rounded-lg p-2 text-muted transition hover:bg-hover hover:text-ink"
                  onClick={toggleSidebar}
                  aria-label="Close sidebar"
                  title="Close sidebar"
                >
                  <IconSidebar width={18} height={18} />
                </button>
              </div>

              {/* New Chat Button */}
              <div className="px-2.5">
                <button
                  onClick={newChat}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition hover:bg-hover"
                >
                  <IconCompose width={16} height={16} className="text-muted" /> New chat
                </button>
              </div>

              {/* Recents label & list */}
              <div className="mt-5 px-5 text-[11px] font-semibold text-muted">Recents</div>
              <nav className="mt-1.5 flex-1 overflow-y-auto px-2.5 pb-4">
                {sessions.length === 0 && (
                  <p className="px-2.5 py-2 text-[13px] text-muted">Your conversations appear here.</p>
                )}
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`group flex items-center rounded-xl transition ${
                      s.id === sessionId ? "bg-hover text-ink" : "text-ink/80 hover:bg-hover"
                    }`}
                  >
                    <button
                      onClick={() => openSession(s.id)}
                      className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-[13px]"
                    >
                      {s.title}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSession(s.id);
                      }}
                      className="mr-1 rounded-full p-1.5 text-muted opacity-0 transition hover:text-red-500 group-hover:opacity-100 max-md:opacity-60"
                      aria-label="Delete chat"
                    >
                      <IconTrash width={14} height={14} />
                    </button>
                  </div>
                ))}
              </nav>

              {/* Bottom Settings Toggles */}
              <div className="p-3 pb-[max(env(safe-area-inset-bottom),12px)]">
                <div className="divide-y divide-line rounded-2xl bg-hover text-[13px]">
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    Read answers aloud
                    <Toggle
                      label="Read answers aloud"
                      checked={autoSpeak}
                      onChange={(v) => {
                        setAutoSpeak(v);
                        savePref("autoSpeak", v);
                        if (!v) voice.cancel();
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <span>Voice</span>
                    <Segmented
                      size="sm"
                      value={lang}
                      onChange={(v) => {
                        setLang(v);
                        savePref("lang", v);
                      }}
                      options={[
                        { id: "bn-BD", label: "বাংলা" },
                        { id: "en-US", label: "English" },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* ── Main Chat Area ── */}
      <main className="relative flex min-w-0 flex-1 flex-col pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {/* Top Header Bar */}
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 pb-3 pt-[max(env(safe-area-inset-top),12px)] md:px-5">
          <div className="flex items-center gap-2">
            {showSidebar && (
              <button
                className={`rounded-lg p-2 text-muted transition hover:bg-hover hover:text-ink ${
                  collapsed ? "" : "md:hidden"
                }`}
                onClick={toggleSidebar}
                aria-label="Open sidebar"
                title="Open sidebar"
              >
                <IconSidebar width={18} height={18} />
              </button>
            )}
          </div>

          <div
            className={`transition-all duration-300 ease-out overflow-hidden ${
              showModeSwitch
                ? "opacity-100 max-h-20 translate-y-0"
                : "opacity-0 max-h-0 -translate-y-2 pointer-events-none"
            }`}
            aria-hidden={!showModeSwitch}
          >
            <Segmented
              value={mode}
              onChange={(id) => {
                setMode(id);
                savePref("mode", id);
              }}
              options={MODES.map((m) => ({ id: m.id, label: m.label, title: m.hint }))}
            />
          </div>

          <div className="flex items-center justify-end gap-1.5 sm:gap-2">
            {/* Live Search Panel Button (visible if search data exists) */}
            {activeWebSearch && (
              <button
                onClick={() => setIsSearchOpen((v) => !v)}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${
                  isSearchOpen ? "bg-accent text-on-accent" : "bg-hover text-muted hover:text-ink"
                }`}
                title="Toggle Web Search Results"
              >
                Web Search
              </button>
            )}

            {/* Hands-free Voice Button */}
            {mic.supported && (
              <button
                onClick={() => {
                  voice.unlock();
                  mic.clearError();
                  setVoiceOverlayOpen(true);
                  void mic.start("conversation");
                }}
                aria-label="Voice conversation"
                title="Talk hands-free"
                className="flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-[13px] font-medium text-ink transition hover:bg-[var(--thumb)]/40"
              >
                <IconWave width={15} height={15} /> <span className="max-sm:hidden">Voice</span>
              </button>
            )}

            {/* Gear Icon (Settings) */}
            <button
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Open settings"
              title="Settings"
              className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-hover hover:text-ink"
            >
              <IconGear width={18} height={18} />
            </button>
          </div>
        </header>

        {/* Scroller: Hero / Messages */}
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="flex-1 overflow-y-auto"
        >
          {empty ? (
            <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-5 pb-10">
              {/* 3D Floating Eagle Avatar */}
              <div className="rise h-[220px] w-full max-w-xl sm:h-[300px]">
                <Avatar branding={branding} state={avatarState} />
              </div>

              {/* Exact Hero Text Requested */}
              <h1
                className="rise text-sheen mt-4 text-balance text-center font-display text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px]"
                style={{ animationDelay: "80ms" }}
              >
                {headline}
              </h1>
              {subline && (
                <p
                  className="rise mt-3 text-center text-[19px] text-muted sm:text-[22px]"
                  style={{ animationDelay: "140ms" }}
                >
                  {subline}
                </p>
              )}

              {/* Rounded Dark Suggestion Cards with Chevron */}
              <div className="mt-10 grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
                {SUGGESTIONS.map((s, i) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    style={{ animationDelay: `${200 + i * 60}ms` }}
                    className="rise group flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left text-[14px] text-ink/90 transition duration-300 hover:-translate-y-px hover:bg-surface-2"
                  >
                    {s}
                    <IconChevronRight
                      width={15}
                      height={15}
                      className="shrink-0 text-muted transition-transform duration-300 group-hover:translate-x-0.5"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-[min(820px,100%)] space-y-7 px-4 pb-6 pt-4 md:px-6">
              {messages.map((m, i) => (
                <Message
                  key={i}
                  m={m}
                  branding={branding}
                  onOpenSearch={(w) => {
                    setActiveWebSearch(w);
                    setIsSearchOpen(true);
                  }}
                  onSpeak={(t) => {
                    voice.cancel();
                    voice.enqueue(t);
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── Composer (Mercy exact style) ── */}
        <div className="px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 md:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="material lift mx-auto flex max-w-[min(820px,100%)] flex-wrap items-end gap-1 rounded-[26px] border border-line p-1.5 transition focus-within:border-[color-mix(in_oklab,var(--accent)_45%,var(--border))]"
          >
            {mic.supported && (
              <button
                type="button"
                onClick={dictate}
                className={`grid size-9 shrink-0 place-items-center rounded-full transition ${
                  mic.listening ? "bg-red-500/15 text-red-500" : "text-muted hover:bg-hover hover:text-ink"
                }`}
                aria-label="Dictate"
                title={`Dictate (${lang === "bn-BD" ? "Bangla" : "English"})`}
              >
                <IconMic />
              </button>
            )}
            <textarea
              ref={textarea}
              rows={1}
              value={
                mic.listening && !voiceOverlayOpen && mic.interim
                  ? input
                    ? `${input} ${mic.interim}`
                    : mic.interim
                  : input
              }
              onChange={(e) => setInput(e.target.value)}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = "auto";
                el.style.height = Math.min(el.scrollHeight, 200) + "px";
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={`Message ${branding.name}`}
              className="max-h-[200px] min-h-9 flex-1 resize-none bg-transparent px-2 py-[7px] text-[15px] outline-none placeholder:text-muted"
            />
            {busy || voice.speaking ? (
              <button
                type="button"
                onClick={stop}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-bg transition"
                aria-label="Stop"
              >
                <IconStop width={14} height={14} />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition duration-300 disabled:bg-surface-3 disabled:text-muted"
                aria-label="Send"
              >
                <IconArrowUp width={17} height={17} />
              </button>
            )}
          </form>
          <p className="mt-2 text-center text-[11px] text-muted">
            {branding.name} can make mistakes. Check important info.
          </p>
        </div>

        {/* ── Right Sliding Live Search Window ── */}
        <SearchResultsPanel
          isOpen={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          searchData={activeWebSearch}
          width={isMobile ? undefined : searchResize.width}
          dragHandleProps={isMobile ? undefined : searchResize.handleProps}
        />

        {/* ── Settings Modal ── */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
        />

        {/* ── Voice Overlay ── */}
        {voiceOverlayOpen && (
          <VoiceOverlay
            branding={branding}
            state={avatarState}
            interim={mic.interim}
            note={mic.error}
            last={messages.at(-1)}
            lang={lang}
            onLang={(v) => {
              setLang(v);
              savePref("lang", v);
            }}
            onClose={() => {
              voiceTurnActive.current = false;
              mic.stop();
              voice.cancel();
              setVoiceOverlayOpen(false);
            }}
            onResume={() => {
              voice.unlock();
              mic.clearError();
              void mic.start("conversation");
            }}
            onInterrupt={() => {
              stop();
              voice.unlock();
              mic.clearError();
              void mic.start("conversation");
            }}
          />
        )}
      </main>
    </div>
  );
}
