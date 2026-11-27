"use client";

import { useState } from "react";
import type { UiMessage } from "@/lib/client";
import type { Branding } from "@/lib/settings";
import { AvatarMark } from "./Avatar";
import { IconBook, IconCopy, IconGlobe, IconSpeaker } from "./icons";
import { Markdown } from "./Markdown";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const chip = "inline-flex items-center gap-1.5 rounded-full bg-hover px-2.5 py-1 text-[11.5px] font-medium text-muted";
const action = "grid size-7 place-items-center rounded-full transition hover:bg-hover hover:text-ink";

export function Message({
  m,
  branding,
  onSpeak,
  onOpenSearch,
}: {
  m: UiMessage;
  branding: Branding;
  onSpeak: (text: string) => void;
  onOpenSearch?: (search: any) => void;
}) {
  const [copied, setCopied] = useState(false);

  if (m.role === "user") {
    return (
      <div className="rise flex flex-col items-end gap-1.5">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-[22px] bg-bubble px-4 py-2.5 leading-relaxed text-[15px]">
          {m.content.trim()}
        </div>
      </div>
    );
  }

  return (
    <div className="rise flex gap-3">
      <div className="pt-[3px]">
        <AvatarMark branding={branding} size={26} />
      </div>
      <div className="min-w-0 flex-1 text-[15px]">
        {(m.route === "realtime" || (m.sources && m.sources.length > 0)) && (
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            {m.route === "realtime" && (
              <span className={chip}>
                <IconGlobe width={12} height={12} /> Web
              </span>
            )}
            {m.sources && m.sources.length > 0 ? (
              <details className="group">
                <summary className={`${chip} cursor-pointer list-none transition hover:text-ink`}>
                  <IconBook width={12} height={12} /> {m.sources.length} {m.sources.length === 1 ? "source" : "sources"}
                </summary>
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface text-[12px]">
                  {m.sources.map((s, i) => (
                    <li key={i} className="flex justify-between gap-3 px-3 py-2">
                      <span className="truncate">
                        {s.source.replace(/\.(json|md|txt)$/i, "")}
                        {s.heading && <span className="text-muted"> › {s.heading}</span>}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted">
                        {s.similarity !== null && s.similarity !== undefined ? `${Math.round(s.similarity * 100)}%` : "keyword"}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        )}

        {m.web?.results && m.web.results.length > 0 && (
          <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {m.web.results.map((w, i) => (
              <a
                key={i}
                href={w.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-52 shrink-0 rounded-2xl border border-line bg-surface p-3 transition duration-300 hover:-translate-y-px hover:bg-surface-2"
              >
                <div className="truncate text-[11px] text-muted">{hostOf(w.url)}</div>
                <div className="mt-1 line-clamp-2 text-[12.5px] font-medium leading-snug">{w.title}</div>
              </a>
            ))}
          </div>
        )}

        {m.content ? (
          <Markdown content={m.content} />
        ) : m.pending ? (
          <span className="shimmer inline-block text-muted">Thinking…</span>
        ) : null}

        {m.content && !m.pending && (
          <div className="mt-2.5 flex items-center gap-1 text-muted">
            <button
              onClick={() => {
                void navigator.clipboard.writeText(m.content);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className={action}
              aria-label="Copy answer"
              title={copied ? "Copied" : "Copy"}
            >
              <IconCopy width={14} height={14} />
            </button>
            <button onClick={() => onSpeak(m.content)} className={action} aria-label="Read aloud" title="Read aloud">
              <IconSpeaker width={14} height={14} />
            </button>
            {m.web && onOpenSearch && (
              <button
                onClick={() => onOpenSearch(m.web)}
                className="ml-2 text-[12px] font-medium text-accent hover:underline"
              >
                View live search details
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
