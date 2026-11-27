"use client";

import { useState } from "react";

interface IdentityEditorProps {
  initialIdentity: Record<string, unknown>;
  initialPromptPreview: string;
}

export function IdentityEditor({ initialIdentity, initialPromptPreview }: IdentityEditorProps) {
  const idObj = (initialIdentity.duke_ai_identity as Record<string, unknown>) || {};
  const [name, setName] = useState(String(idObj.name || "Duke AI"));
  const [fullName, setFullName] = useState(
    String(idObj.full_name || "The Duke of Edinburgh's Award Programme Virtual Assistant")
  );
  const [description, setDescription] = useState(String(idObj.description || ""));
  const [rulesText, setRulesText] = useState(
    Array.isArray(idObj.identity_rules) ? (idObj.identity_rules as string[]).join("\n") : ""
  );
  const [promptPreview, setPromptPreview] = useState(initialPromptPreview);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const updatedIdentity = {
        ...initialIdentity,
        duke_ai_identity: {
          ...idObj,
          name: name.trim(),
          full_name: fullName.trim(),
          description: description.trim(),
          identity_rules: rulesText
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean),
        },
      };

      const res = await fetch("/api/admin/identity", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identity: updatedIdentity }),
      });

      const data = (await res.json()) as { ok?: boolean; promptPreview?: string; error?: string };
      if (!res.ok) {
        setStatusMsg(data.error || "Failed to save");
      } else {
        if (data.promptPreview) setPromptPreview(data.promptPreview);
        setStatusMsg("Saved to Neon settings table.");
      }
    } catch {
      setStatusMsg("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 space-y-6 p-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Assistant Identity</h1>
        <p className="text-sm text-muted">Configure Duke AI persona, system prompt rules, and behavioural tone.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-ink">Core Persona</h2>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Assistant Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Full Title / Role</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 p-3 text-xs leading-relaxed text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Identity Rules (one per line)</label>
              <textarea
                rows={6}
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 p-3 text-xs font-mono leading-relaxed text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Identity Changes"}
              </button>
              {statusMsg && <span className="text-xs text-muted">{statusMsg}</span>}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">Live System Prompt Preview</h2>
            <p className="mt-1 text-[11px] text-muted">Generated from current identity settings:</p>
            <pre className="mt-3 max-h-[340px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-3 text-[11px] font-mono leading-relaxed text-ink/90">
              {promptPreview}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
