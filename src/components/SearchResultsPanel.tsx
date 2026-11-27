"use client";

import React from "react";
import type { WebSearch } from "@/lib/client";
import { IconX } from "./icons";

interface SearchResultsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  searchData: WebSearch | null;
  /** Current panel width in px (from useDragResize). Desktop only. */
  width?: number;
  /** Props to spread on the left-edge drag handle (from useDragResize). */
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement> & { style?: React.CSSProperties };
}

/**
 * Right-side sliding panel for live web search results.
 * Accepts an optional `width` and `dragHandleProps` from the parent's
 * useDragResize hook for desktop-only resizing.
 */
export function SearchResultsPanel({
  isOpen,
  onClose,
  searchData,
  width,
  dragHandleProps,
}: SearchResultsPanelProps) {
  if (!isOpen) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm sm:hidden"
        onClick={onClose}
      />

      <aside
        className="search-results-widget open glass-panel fixed top-[calc(var(--header-h)+8px)] right-0 bottom-[calc(var(--input-bar-h)+8px)] z-40 flex flex-col border-l border-white/10 shadow-2xl transition-transform duration-300 ease-out"
        style={{
          width: width ? `${width}px` : "min(380px, 95vw)",
          background: "rgba(18, 18, 20, 0.94)",
          backdropFilter: "blur(20px)",
          borderTopLeftRadius: "16px",
          borderBottomLeftRadius: "16px",
        }}
        aria-label="Web Search Results"
      >
        {/* Drag handle — desktop only, left edge */}
        {dragHandleProps && (
          <div
            {...dragHandleProps}
            className={[
              "absolute top-0 bottom-0 left-0 z-10 w-1",
              "cursor-col-resize",
              "hover:bg-accent/40 active:bg-accent/60",
              "transition-colors duration-150",
              "hidden md:block",
            ].join(" ")}
            style={{ touchAction: "none", borderTopLeftRadius: "16px", borderBottomLeftRadius: "16px" }}
          />
        )}

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            <h3 className="text-sm font-semibold text-ink tracking-tight">Live web search</h3>
          </div>
          <button
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg bg-white/5 border border-white/10 text-muted transition hover:bg-white/10 hover:text-ink"
            title="Close panel"
          >
            <IconX width={16} height={16} />
          </button>
        </div>

        {/* Query */}
        {searchData?.query && (
          <div className="border-b border-white/5 px-5 py-3 text-xs font-medium text-accent break-words shrink-0">
            Query: &ldquo;{searchData.query}&rdquo;
          </div>
        )}

        {/* AI Answer Summary */}
        {searchData?.answer && (
          <div className="border-b border-white/10 bg-accent/5 px-5 py-3 text-xs leading-relaxed text-ink/90 max-h-44 overflow-y-auto shrink-0">
            <div className="font-semibold text-accent mb-1 uppercase tracking-wider text-[10px]">
              Summary
            </div>
            {searchData.answer}
          </div>
        )}

        {/* Sources list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!searchData || !searchData.results || searchData.results.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted">
              No web results available for this query.
            </div>
          ) : (
            searchData.results.map((res, i) => {
              let domain = res.url;
              try {
                domain = new URL(res.url).hostname.replace(/^www\./, "");
              } catch {}

              return (
                <div
                  key={i}
                  className="rounded-xl border border-white/5 bg-white/[0.03] p-3.5 transition hover:bg-white/[0.06] hover:border-white/10 flex flex-col gap-1.5"
                >
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-ink line-clamp-2 hover:text-accent transition leading-snug"
                  >
                    {res.title || domain}
                  </a>
                  <p className="text-[12px] text-muted line-clamp-3 leading-relaxed">
                    {res.content}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-accent/80 font-mono">
                    <span className="truncate max-w-[200px]">{domain}</span>
                    {typeof res.score === "number" && (
                      <span className="text-muted">{(res.score * 100).toFixed(0)}% match</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}
