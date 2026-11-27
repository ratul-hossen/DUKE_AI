"use client";

import { useState } from "react";
import Image from "next/image";

interface BrandingEditorProps {
  initialBranding: {
    name: string;
    tagline: string;
    accent: string;
    greeting: string;
  };
}

export function BrandingEditor({ initialBranding }: BrandingEditorProps) {
  const [name, setName] = useState(initialBranding.name);
  const [tagline, setTagline] = useState(initialBranding.tagline);
  const [accent, setAccent] = useState(initialBranding.accent);
  const [greeting, setGreeting] = useState(initialBranding.greeting);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/branding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branding: { name, tagline, accent, greeting, avatar: "eagle" },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      setStatusMsg(res.ok ? "Branding saved to Neon settings." : data.error || "Failed to save.");
    } catch {
      setStatusMsg("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 space-y-6 p-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Branding & Appearance</h1>
        <p className="text-sm text-muted">Manage colours, visual assets, 3D Hero avatar, and marks.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-ink">Brand Assets</h2>
            <div className="flex items-center gap-4">
              <div className="size-16 rounded-2xl border border-line bg-surface-2 p-2 flex items-center justify-center">
                <Image src="/icons/icon-128.png" alt="Duke Mark" width={48} height={48} className="rounded-full" />
              </div>
              <div>
                <div className="text-xs font-semibold text-ink">Official Emblem Mark</div>
                <div className="text-[11px] text-muted">Used in header, message rows, and favicon icons</div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Display Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Tagline</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Hero Greeting</label>
              <input
                type="text"
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Accent Color (Gold Token)</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="size-8 rounded-lg border border-line cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink font-mono"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Branding Settings"}
              </button>
              {statusMsg && <span className="text-xs text-muted">{statusMsg}</span>}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">Theme Overview</h2>
            <p className="mt-2 text-xs text-muted leading-relaxed">
              Duke AI adopts Mercy&apos;s Apple-style graphite tokens. Light, Dark, and System modes dynamically sync across client layouts.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
