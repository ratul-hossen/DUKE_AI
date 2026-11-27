"use client";

import { useState } from "react";

interface IdentityEditorProps {
  initialIdentity: Record<string, unknown>;
  initialPromptPreview: string;
}

type TabId = "persona" | "diu" | "org" | "award" | "raw";

const TABS: { id: TabId; label: string }[] = [
  { id: "persona", label: "Duke AI Persona" },
  { id: "diu", label: "DIU & DSA Office" },
  { id: "org", label: "Organization (DEA BD)" },
  { id: "award", label: "Award & Project" },
  { id: "raw", label: "Full JSON" },
];

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function asLines(val: unknown): string {
  return Array.isArray(val) ? val.map((x) => String(x)).join("\n") : "";
}

function fromLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function IdentityEditor({ initialIdentity, initialPromptPreview }: IdentityEditorProps) {
  const [tab, setTab] = useState<TabId>("persona");
  const [identity, setIdentity] = useState<Record<string, unknown>>(initialIdentity);
  const [rawJson, setRawJson] = useState<string>(JSON.stringify(initialIdentity, null, 2));
  const [promptPreview, setPromptPreview] = useState(initialPromptPreview);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const idObj = asObj(identity.duke_ai_identity);
  const policyObj = asObj(idObj.response_policy);
  const diuObj = asObj(identity.diu_dofe_programme);
  const officeObj = asObj(diuObj.office);
  const orgObj = asObj(identity.organization);
  const orgContact = asObj(orgObj.contact);
  const orgReg = asObj(orgObj.registration);
  const missionObj = asObj(identity.mission_and_vision);
  const awardObj = asObj(identity.the_duke_of_edinburghs_international_award);
  const awardElig = asObj(awardObj.eligibility);
  const projectObj = asObj(identity.duke_ai_project);
  const devObj = asObj(projectObj.developer);
  const supObj = asObj(projectObj.supervisor);

  const updateSection = (sectionKey: string, patch: Record<string, unknown>) => {
    setIdentity((prev) => {
      const next = {
        ...prev,
        [sectionKey]: {
          ...asObj(prev[sectionKey]),
          ...patch,
        },
      };
      setRawJson(JSON.stringify(next, null, 2));
      return next;
    });
  };

  const updateNested = (sectionKey: string, childKey: string, patch: Record<string, unknown>) => {
    setIdentity((prev) => {
      const sec = asObj(prev[sectionKey]);
      const next = {
        ...prev,
        [sectionKey]: {
          ...sec,
          [childKey]: {
            ...asObj(sec[childKey]),
            ...patch,
          },
        },
      };
      setRawJson(JSON.stringify(next, null, 2));
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      let payload = identity;
      if (tab === "raw") {
        try {
          payload = JSON.parse(rawJson) as Record<string, unknown>;
          setIdentity(payload);
        } catch {
          setStatusMsg({ ok: false, text: "Invalid JSON syntax. Please check formatting." });
          setSaving(false);
          return;
        }
      }

      const res = await fetch("/api/admin/identity", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identity: payload }),
      });

      const data = (await res.json()) as { ok?: boolean; promptPreview?: string; error?: string };
      if (!res.ok) {
        setStatusMsg({ ok: false, text: data.error || "Failed to save." });
      } else {
        if (data.promptPreview) setPromptPreview(data.promptPreview);
        setStatusMsg({ ok: true, text: "Saved to Neon settings table." });
      }
    } catch {
      setStatusMsg({ ok: false, text: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[14px] text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40";
  const labelCls = "mb-1.5 block text-[13.5px] font-medium text-ink";

  return (
    <div className="flex-1 space-y-6 p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Assistant Identity &amp; Knowledge Profile
          </h1>
          <p className="mt-1 text-[14.5px] text-ink/75">
            Edit every field of Duke AI&apos;s database identity (`identity.json` / `settings.identity`).
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-xl bg-accent px-5 py-2.5 text-[14px] font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save All Changes"}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-[14px] ${
            statusMsg.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-danger/30 bg-danger/10 text-danger"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-[14px] font-medium transition ${
              tab === t.id
                ? "bg-accent text-on-accent"
                : "bg-surface text-ink/80 hover:bg-hover hover:text-ink border border-line"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {tab === "persona" && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold text-ink">Core Persona &amp; Rules</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Assistant Name</label>
                  <input
                    type="text"
                    value={asStr(idObj.name)}
                    onChange={(e) => updateSection("duke_ai_identity", { name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Full Title</label>
                  <input
                    type="text"
                    value={asStr(idObj.full_name)}
                    onChange={(e) => updateSection("duke_ai_identity", { full_name: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Description</label>
                <textarea
                  rows={3}
                  value={asStr(idObj.description)}
                  onChange={(e) => updateSection("duke_ai_identity", { description: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Primary Purpose</label>
                <textarea
                  rows={2}
                  value={asStr(idObj.primary_purpose)}
                  onChange={(e) => updateSection("duke_ai_identity", { primary_purpose: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Example Introduction</label>
                <textarea
                  rows={2}
                  value={asStr(idObj.example_introduction)}
                  onChange={(e) => updateSection("duke_ai_identity", { example_introduction: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Core Responsibilities (one per line)</label>
                <textarea
                  rows={5}
                  value={asLines(idObj.core_responsibilities)}
                  onChange={(e) =>
                    updateSection("duke_ai_identity", { core_responsibilities: fromLines(e.target.value) })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Identity Rules (one per line)</label>
                <textarea
                  rows={5}
                  value={asLines(idObj.identity_rules)}
                  onChange={(e) =>
                    updateSection("duke_ai_identity", { identity_rules: fromLines(e.target.value) })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Response Policy (Unknown Info)</label>
                <textarea
                  rows={2}
                  value={asStr(policyObj.unknown_information)}
                  onChange={(e) =>
                    updateNested("duke_ai_identity", "response_policy", { unknown_information: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === "diu" && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold text-ink">DIU &amp; Office of Students&apos; Affairs (DSA)</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Institution</label>
                  <input
                    type="text"
                    value={asStr(diuObj.institution)}
                    onChange={(e) => updateSection("diu_dofe_programme", { institution: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Responsible Office</label>
                  <input
                    type="text"
                    value={asStr(diuObj.responsible_office)}
                    onChange={(e) => updateSection("diu_dofe_programme", { responsible_office: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Office Name</label>
                <input
                  type="text"
                  value={asStr(officeObj.name)}
                  onChange={(e) => updateNested("diu_dofe_programme", "office", { name: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Office Location</label>
                <input
                  type="text"
                  value={asStr(officeObj.location)}
                  onChange={(e) => updateNested("diu_dofe_programme", "office", { location: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>DSA Phone</label>
                  <input
                    type="text"
                    value={asStr(officeObj.phone)}
                    onChange={(e) => updateNested("diu_dofe_programme", "office", { phone: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>DSA Email</label>
                  <input
                    type="text"
                    value={asStr(officeObj.email)}
                    onChange={(e) => updateNested("diu_dofe_programme", "office", { email: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Administrative Referral Note</label>
                <textarea
                  rows={3}
                  value={asStr(diuObj.administrative_referral)}
                  onChange={(e) => updateSection("diu_dofe_programme", { administrative_referral: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === "org" && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold text-ink">DofE Foundation Bangladesh (DEA BD)</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Organization Name</label>
                  <input
                    type="text"
                    value={asStr(orgObj.name)}
                    onChange={(e) => updateSection("organization", { name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Registration Number</label>
                  <input
                    type="text"
                    value={asStr(orgReg.registration_number)}
                    onChange={(e) =>
                      updateNested("organization", "registration", { registration_number: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Office Address</label>
                <input
                  type="text"
                  value={asStr(orgContact.address)}
                  onChange={(e) => updateNested("organization", "contact", { address: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Email</label>
                  <input
                    type="text"
                    value={asStr(orgContact.email)}
                    onChange={(e) => updateNested("organization", "contact", { email: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone</label>
                  <input
                    type="text"
                    value={asStr(orgContact.phone)}
                    onChange={(e) => updateNested("organization", "contact", { phone: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Website</label>
                  <input
                    type="text"
                    value={asStr(orgContact.website)}
                    onChange={(e) => updateNested("organization", "contact", { website: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Office Hours</label>
                  <input
                    type="text"
                    value={asStr(orgContact.office_hours)}
                    onChange={(e) => updateNested("organization", "contact", { office_hours: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Mission</label>
                <textarea
                  rows={3}
                  value={asStr(missionObj.mission)}
                  onChange={(e) => updateSection("mission_and_vision", { mission: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === "award" && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold text-ink">Award &amp; Project Credits</h2>

              <div>
                <label className={labelCls}>Official Award Name</label>
                <input
                  type="text"
                  value={asStr(awardObj.official_name)}
                  onChange={(e) =>
                    updateSection("the_duke_of_edinburghs_international_award", { official_name: e.target.value })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Award Definition</label>
                <textarea
                  rows={2}
                  value={asStr(awardObj.definition)}
                  onChange={(e) =>
                    updateSection("the_duke_of_edinburghs_international_award", { definition: e.target.value })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Eligibility Age Range</label>
                <input
                  type="text"
                  value={asStr(awardElig.age_range)}
                  onChange={(e) =>
                    updateNested("the_duke_of_edinburghs_international_award", "eligibility", {
                      age_range: e.target.value,
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div className="border-t border-line pt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Developer Name</label>
                  <input
                    type="text"
                    value={asStr(devObj.name)}
                    onChange={(e) => updateNested("duke_ai_project", "developer", { name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Developer Email</label>
                  <input
                    type="text"
                    value={asStr(devObj.email)}
                    onChange={(e) => updateNested("duke_ai_project", "developer", { email: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Supervisor Name</label>
                  <input
                    type="text"
                    value={asStr(supObj.name)}
                    onChange={(e) => updateNested("duke_ai_project", "supervisor", { name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Supervisor Designation</label>
                  <input
                    type="text"
                    value={asStr(supObj.designation)}
                    onChange={(e) => updateNested("duke_ai_project", "supervisor", { designation: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          )}

          {tab === "raw" && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
              <h2 className="font-display text-lg font-semibold text-ink">Full `identity.json` Editor</h2>
              <p className="text-[13.5px] text-ink/75">
                Edit any nested field (including trustees, impact areas, or award sections) directly as JSON.
              </p>
              <textarea
                rows={20}
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 p-4 text-[13.5px] font-mono leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-lg font-semibold text-ink">Live System Prompt Preview</h2>
            <p className="mt-1 text-[13px] text-ink/75">Generated from current saved identity settings:</p>
            <pre className="mt-4 max-h-[460px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-4 text-[13px] font-mono leading-relaxed text-ink">
              {promptPreview}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
