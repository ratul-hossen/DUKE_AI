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

  const inputCls =
    "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[14px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40";

  return (
    <div className="flex-1 space-y-6 p-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Branding &amp; Appearance</h1>
        <p className="mt-1 text-[14.5px] text-ink/75">Manage colours, visual assets, 3D Hero avatar, and marks.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-ink">Brand Assets</h2>
            <div className="flex items-center gap-4">
              <div className="size-16 rounded-2xl border border-line bg-surface-2 p-2 flex items-center justify-center">
                <Image src="/icons/icon-128.png" alt="Duke Mark" width={48} height={48} className="rounded-full" />
              </div>
              <div>
                <div className="text-[14.5px] font-semibold text-ink">Official Emblem Mark</div>
                <div className="text-[13.5px] text-ink/75">Used in header, message rows, and favicon icons</div>
              </div>
            </div>

            <div>
              <label className="block text-[13.5px] font-medium text-ink mb-1.5">Display Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-medium text-ink mb-1.5">Tagline</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-medium text-ink mb-1.5">Hero Greeting</label>
              <input
                type="text"
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-[13.5px] font-medium text-ink mb-1.5">Accent Color (Gold Token)</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="size-10 rounded-lg border border-line cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-[14px] text-ink font-mono"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-xl bg-accent px-5 py-2.5 text-[14px] font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Branding Settings"}
              </button>
              {statusMsg && <span className="text-[14px] text-ink/80">{statusMsg}</span>}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-lg font-semibold text-ink">Theme Overview</h2>
            <p className="mt-2 text-[14px] text-ink/75 leading-relaxed">
              Duke AI adopts Mercy&apos;s Apple-style graphite tokens. Light, Dark, and System modes dynamically sync across client layouts.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
