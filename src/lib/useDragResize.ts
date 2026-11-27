"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadPref, savePref } from "./client";

interface DragResizeOptions {
  /** localStorage key to persist width */
  storageKey: string;
  /** Default width in px (also restored on double-click) */
  defaultWidth: number;
  /** Minimum width in px */
  minWidth: number;
  /** Maximum width in px */
  maxWidth: number;
  /**
   * Which side the handle is on relative to the resizable panel.
   * "right" → handle on the right edge of the panel (left sidebar).
   * "left"  → handle on the left edge of the panel (right panel).
   */
  handleSide: "right" | "left";
}

interface DragResizeResult {
  width: number;
  handleProps: {
    onMouseDown: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
    style: React.CSSProperties;
    className: string;
    "aria-hidden": true;
  };
}

/**
 * Returns the current pixel width of a resizable panel plus the props to
 * spread on the drag handle element.  Desktop only — the hook reads the
 * stored width on mount and writes it on every drag end.
 */
export function useDragResize({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
  handleSide,
}: DragResizeOptions): DragResizeResult {
  const [width, setWidth] = useState<number>(defaultWidth);
  const dragging = useRef(false);
  const startX = useRef(0);
  const startW = useRef(0);

  // Load persisted width once on mount (client only)
  useEffect(() => {
    const stored = loadPref<number>(storageKey, defaultWidth);
    // Clamp in case the user resized the viewport since last visit
    setWidth(Math.min(Math.max(stored, minWidth), maxWidth));
  }, [storageKey, defaultWidth, minWidth, maxWidth]);

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!dragging.current) return;
      const delta = e.clientX - startX.current;
      const next =
        handleSide === "right"
          ? startW.current + delta   // left sidebar: drag right → wider
          : startW.current - delta;  // right panel:  drag left → wider
      setWidth(Math.min(Math.max(next, minWidth), maxWidth));
    },
    [handleSide, minWidth, maxWidth],
  );

  const onMouseUp = useCallback(
    (e: MouseEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      // Persist final width
      const delta = e.clientX - startX.current;
      const final =
        handleSide === "right"
          ? startW.current + delta
          : startW.current - delta;
      const clamped = Math.min(Math.max(final, minWidth), maxWidth);
      savePref(storageKey, clamped);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    },
    [handleSide, minWidth, maxWidth, storageKey, onMouseMove],
  );

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragging.current = true;
      startX.current = e.clientX;
      startW.current = width;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [width, onMouseMove, onMouseUp],
  );

  const onDoubleClick = useCallback(() => {
    setWidth(defaultWidth);
    savePref(storageKey, defaultWidth);
  }, [defaultWidth, storageKey]);

  return {
    width,
    handleProps: {
      onMouseDown,
      onDoubleClick,
      "aria-hidden": true,
      className: [
        "absolute top-0 bottom-0 z-10 w-1 cursor-col-resize",
        "hover:bg-accent/40 active:bg-accent/60",
        "transition-colors duration-150",
        "hidden md:block", // desktop only
        handleSide === "right" ? "right-0" : "left-0",
      ].join(" "),
      style: { touchAction: "none" },
    },
  };
}
