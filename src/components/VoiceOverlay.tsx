"use client";

import type { Branding } from "@/lib/settings";
import { Avatar } from "./Avatar";
import type { AvatarState } from "./Eagle3D";
import { IconX } from "./icons";
import { Segmented } from "./ui";

const LABEL: Record<AvatarState, string> = {
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
};

export function VoiceOverlay({
  branding,
  state,
  interim,
  last,
  lang,
  onLang,
  onClose,
  note = "",
  onResume,
  onInterrupt,
}: {
  branding: Branding;
  state: AvatarState;
  interim: string;
  last?: any;
  lang: string;
  onLang: (lang: string) => void;
  onClose: () => void;
  note?: string;
  onResume?: () => void;
  onInterrupt?: () => void;
}) {
  const label = note ? "Paused" : LABEL[state];
  const reply = last?.role === "assistant" ? last.content : "";
  const caption = note || (state === "listening" ? interim : reply);
  const canInterrupt = Boolean(onInterrupt) && !note && (state === "speaking" || state === "thinking");
  const hint = note
    ? ""
    : state === "listening"
      ? lang === "bn-BD"
        ? "বলুন — থামলে আমি উত্তর দেব"
        : "Go ahead — I'll answer when you pause"
      : state === "speaking"
        ? "Tap to interrupt"
        : state === "thinking"
          ? "Tap to stop"
          : "";
  const tone = note ? "bg-surface-3 text-muted" : state === "listening" ? "bg-[#30d158]/15 text-[#30d158]" : state === "speaking" ? "bg-accent/15 text-accent" : "bg-hover text-ink/80";

  return (
    <div
      role="dialog"
      aria-label={`Voice conversation with ${branding.name}`}
      data-voice-state={note ? "paused" : state}
      className="material fixed inset-0 z-50 flex flex-col items-center justify-center px-6 pb-[max(env(safe-area-inset-bottom),16px)] pt-[env(safe-area-inset-top)]"
      onClick={canInterrupt ? onInterrupt : undefined}
    >
      <button
        onClick={onClose}
        className="absolute right-4 top-[calc(env(safe-area-inset-top)+16px)] rounded-full bg-hover p-2.5 text-muted transition hover:text-ink"
        aria-label="Exit voice mode"
      >
        <IconX width={17} height={17} />
      </button>
      <div className="absolute left-4 top-[calc(env(safe-area-inset-top)+16px)]" onClick={(e) => e.stopPropagation()}>
        <Segmented
          size="sm"
          value={lang}
          onChange={onLang}
          options={[
            { id: "bn-BD", label: "বাংলা" },
            { id: "en-US", label: "English" },
          ]}
        />
      </div>
      <div className="h-72 w-full max-w-lg sm:h-96">
        <Avatar branding={branding} state={note ? "idle" : state} />
      </div>
      <div
        className={`mt-6 flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold tracking-wide transition-colors duration-500 ${tone}`}
        aria-live="polite"
      >
        <span className={`size-2 rounded-full bg-current ${!note && state !== "idle" ? "animate-pulse" : "opacity-60"}`} />
        <span className={state === "idle" || note ? "" : "shimmer"}>{label}</span>
      </div>
      <p
        className="mt-4 max-w-xl text-balance text-center font-medium leading-snug tracking-[-0.02em] text-ink/90 line-clamp-4 text-[22px]"
      >
        {caption || `Talk to ${branding.name}`}
      </p>
      <p className="mt-3 h-5 text-center text-[13px] text-muted">{hint}</p>
      <div className="mt-10 flex gap-3" onClick={(e) => e.stopPropagation()}>
        {note && onResume ? (
          <button onClick={onResume} className="rounded-full bg-hover px-7 py-3 text-[15px] font-medium text-ink transition hover:bg-surface-3">
            Try again
          </button>
        ) : null}
        <button onClick={onClose} className="rounded-full bg-[#ff3b30] px-7 py-3 text-[15px] font-medium text-white transition hover:brightness-110">
          End
        </button>
      </div>
    </div>
  );
}
