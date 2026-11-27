"use client";

import React, { useEffect, useRef } from "react";
import { type ThemeMode, useSettings } from "@/lib/settingsContext";
import { IconX } from "./icons";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Reusable toggle switch */
function ToggleSwitch({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-accent/50 ${
        checked ? "bg-accent" : "bg-surface-3"
      }`}
    >
      <span
        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { settings, updateSetting } = useSettings();
  const modalRef = useRef<HTMLDivElement>(null);

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-heading"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
          onClose();
        }
      }}
    >
      <div
        ref={modalRef}
        className="w-full max-w-[420px] rounded-2xl border border-line bg-surface p-6 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-5 border-b border-line">
          <h2 id="settings-heading" className="text-lg font-semibold tracking-tight text-ink">
            Settings
          </h2>
          <button
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg bg-surface-2 border border-line text-muted hover:bg-hover hover:text-ink transition"
            aria-label="Close settings"
          >
            <IconX width={16} height={16} />
          </button>
        </div>

        {/* Settings rows */}
        <div className="divide-y divide-line py-2">
          {/* 0. Appearance / Theme */}
          <div className="flex items-center justify-between py-4">
            <span className="text-[14.5px] font-medium text-ink">Appearance</span>
            <div
              className="flex rounded-lg overflow-hidden border border-line"
              role="group"
              aria-label="Theme"
            >
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSetting("theme", opt.id)}
                  className={`px-3 py-1.5 text-[13px] font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-accent/50 ${
                    settings.theme === opt.id
                      ? "bg-accent text-on-accent"
                      : "bg-surface-2 text-muted hover:bg-hover hover:text-ink"
                  }`}
                  aria-pressed={settings.theme === opt.id}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1. Show chat history sidebar */}
          <div className="flex items-center justify-between py-4">
            <span className="text-[14.5px] font-medium text-ink">
              Show chat history sidebar
            </span>
            <ToggleSwitch
              checked={settings.showSidebar}
              onToggle={() => updateSetting("showSidebar", !settings.showSidebar)}
              label="Show chat history sidebar"
            />
          </div>

          {/* 2. Auto-open search results */}
          <div className="flex items-center justify-between py-4">
            <span className="text-[14.5px] font-medium text-ink">
              Auto-open search results
            </span>
            <ToggleSwitch
              checked={settings.autoOpenSearch}
              onToggle={() => updateSetting("autoOpenSearch", !settings.autoOpenSearch)}
              label="Auto-open search results"
            />
          </div>

          {/* 3. Thinking sound effects */}
          <div className="flex items-center justify-between py-4">
            <span className="text-[14.5px] font-medium text-ink">
              Thinking sound effects
            </span>
            <ToggleSwitch
              checked={settings.thinkingSound}
              onToggle={() => updateSetting("thinkingSound", !settings.thinkingSound)}
              label="Thinking sound effects"
            />
          </div>
        </div>

        {/* Explanatory footer */}
        <div className="pt-3 border-t border-line">
          <p className="text-[12px] leading-relaxed text-muted">
            Appearance follows your system preference by default. The search results panel
            opens automatically when live web information is retrieved. Thinking sounds play
            a gentle cue while Duke AI analyzes your question.
          </p>
        </div>
      </div>
    </div>
  );
}
