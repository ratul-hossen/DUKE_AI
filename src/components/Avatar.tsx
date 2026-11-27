"use client";

import dynamic from "next/dynamic";
import type { Branding } from "@/lib/settings";
import type { AvatarState } from "./Eagle3D";

// three.js is only loaded in the browser, and only when a 3D avatar is shown.
const Avatar3D = dynamic(() => import("./Eagle3D"), { ssr: false, loading: () => <div className="size-full" /> });

/**
 * The large avatar, presented like a product shot: a soft spotlight behind it, a shadow on the
 * floor, and a glow in the brand colour that wakes up while Duke AI listens, thinks or speaks.
 */
export function Avatar({ branding, state = "idle" }: { branding: Branding; state?: AvatarState }) {
  const active = state !== "idle";
  return (
    <div className="relative size-full">
      <div className="stage pointer-events-none absolute inset-[-10%_-5%]" />
      <div
        className={`pointer-events-none absolute left-1/2 top-[55%] h-1/3 w-1/2 -translate-x-1/2 rounded-full blur-3xl transition-opacity duration-700 ${active ? "opacity-40" : "opacity-[0.12]"} ${state === "speaking" ? "animate-pulse" : ""}`}
        style={{ background: "var(--accent)" }}
      />
      <div className="floor-shadow pointer-events-none absolute bottom-[4%] left-1/2 h-[9%] w-[38%] -translate-x-1/2" />
      <div className="relative size-full">
        <Avatar3D kind="eagle" state={state} accent={branding.accent} />
      </div>
    </div>
  );
}

/**
 * Small 2D mark for headers, sidebar, message rows, and voice overlay.
 * Uses the Duke of Edinburgh's Award emblem from /icons/.
 */
export function AvatarMark({ branding, size = 32 }: { branding: Branding; size?: number }) {
  return (
    <img
      src="/icons/icon-128.png"
      alt={branding.name}
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover ring-1 ring-white/10"
      style={{
        width: size,
        height: size,
        background: "color-mix(in oklab, var(--accent) 20%, transparent)",
      }}
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).src = "/dofe-mark.png";
      }}
    />
  );
}
