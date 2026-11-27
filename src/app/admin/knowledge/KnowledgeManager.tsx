"use client";

import { useCallback, useEffect, useState } from "react";

interface DocumentRow {
  id: number;
  slug: string;
  title: string;
  category: string;
  enabled: boolean;
  bytes: number;
  updated_at: string;
  chunk_count: number;
}

const GROUPS = [
  {
    id: "award_levels",
    title: "Award Levels (Bronze, Silver, Gold, Direct Gold)",
    description: "Framework, requirements, and benefits across award levels",
    note: "Silver, Gold, and Direct Gold dedicated details are pending content addition.",
  },
  {
    id: "programme_sections",
    title: "Programme Sections",
    description: "Voluntary Service, Skills, Physical Recreation, Adventurous Journey, Gold Residential Project",
  },
  {
    id: "policies_safeguarding",
    title: "Policies & Safeguarding",
    description: "Safety guidelines, data protection, adult roles, and code of conduct",
  },
  {
    id: "general",
    title: "General",
    description: "Overview, FAQ, History, Governance, Leader & Coordinator Roles",
  },
  {
    id: "dsa",
    title: "Office of Students' Affairs (DSA, DIU)",
    description: "DIU institutional structure, coordination, and student engagement",
  },
];

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function KnowledgeManager() {
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [source, setSource] = useState<string>("loading");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    award_levels: true,
    programme_sections: true,
    policies_safeguarding: false,
    general: false,
    dsa: false,
  });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Upload modal state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState("award_levels");
  const [fileName, setFileName] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [uploading, setUploading] = useState(false);

  // Edit modal state
  const [editingDoc, setEditingDoc] = useState<{ id: number; slug: string; content: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDocs = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/knowledge");
      if (!res.ok) return;
      const data = (await res.json()) as { documents?: DocumentRow[]; source?: string };
      setDocs(data.documents || []);
      setSource(data.source || "database");
    } catch {
      setNotice("Failed to load documents.");
    }
  }, []);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleMove = async (docId: number, toGroup: string) => {
    setBusyId(docId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/knowledge/${docId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: toGroup }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setNotice(d.error || "Move failed (connect Neon DB first).");
      } else {
        setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, category: toGroup } : d)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (doc: DocumentRow) => {
    setBusyId(doc.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/knowledge/${doc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !doc.enabled }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setNotice(d.error || "Toggle failed (connect Neon DB first).");
      } else {
        setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, enabled: !doc.enabled } : d)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleReindex = async (docId: number) => {
    setBusyId(docId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/knowledge/${docId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reindex: true }),
      });
      const d = (await res.json()) as { ok?: boolean; chunk_count?: number; error?: string };
      if (!res.ok) {
        setNotice(d.error || "Re-index failed.");
      } else {
        setNotice(`Re-indexed ${d.chunk_count ?? 0} chunks.`);
        await loadDocs();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: DocumentRow) => {
    if (!confirm(`Delete ${doc.slug} and all its chunks?`)) return;
    setBusyId(doc.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/knowledge/${doc.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setNotice(d.error || "Delete failed.");
      } else {
        setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      }
    } finally {
      setBusyId(null);
    }
  };

  const openEditor = async (doc: DocumentRow) => {
    setBusyId(doc.id);
    try {
      const res = await fetch(`/api/admin/knowledge/${doc.id}`);
      if (!res.ok) {
        setNotice("Edit requires Neon DB to be connected.");
        return;
      }
      const data = (await res.json()) as { document?: { id: number; slug: string; content: string } };
      if (data.document) {
        setEditingDoc(data.document);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingDoc) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/knowledge/${editingDoc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editingDoc.content }),
      });
      const d = (await res.json()) as { ok?: boolean; chunk_count?: number; error?: string };
      if (!res.ok) {
        setNotice(d.error || "Save failed.");
      } else {
        setNotice(`Saved & re-indexed ${d.chunk_count ?? 0} chunks.`);
        setEditingDoc(null);
        await loadDocs();
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileName.trim() || !fileContent.trim()) return;
    setUploading(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: fileName.trim(),
          category: selectedCategory,
          content: fileContent,
        }),
      });
      const d = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setNotice(d.error || "Upload failed.");
      } else {
        setFileName("");
        setFileContent("");
        setUploadModalOpen(false);
        await loadDocs();
      }
    } finally {
      setUploading(false);
    }
  };

  const totalFiles = docs.length;

  return (
    <div className="flex-1 space-y-6 p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Knowledge Base</h1>
          <p className="mt-1 text-[14.5px] text-ink/75">
            {totalFiles} documents organized across {GROUPS.length} categorized groups for RAG retrieval
            {source === "filesystem" ? " (local preview — connect Neon DB to edit & embed)." : "."}
          </p>
        </div>
        <button
          onClick={() => setUploadModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-[14px] font-semibold text-on-accent transition hover:opacity-90 active:scale-95"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Upload Document
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-[14px] text-ink">
          {notice}
        </div>
      )}

      {/* Groups List */}
      <div className="space-y-4">
        {GROUPS.map((group) => {
          const isOpen = openGroups[group.id];
          const items = docs.filter((d) => d.category === group.id);
          return (
            <div key={group.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
              {/* Group Header */}
              <button
                onClick={() => toggleGroup(group.id)}
                className="flex w-full items-center justify-between p-5 text-left transition hover:bg-surface-2"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-[16px] font-semibold text-ink">{group.title}</span>
                    <span className="rounded-full border border-line bg-surface-2 px-3 py-0.5 text-[12.5px] font-mono font-medium text-accent">
                      {items.length} {items.length === 1 ? "file" : "files"}
                    </span>
                  </div>
                  <div className="mt-1 text-[13.5px] text-ink/75">{group.description}</div>
                  {group.note && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] text-amber-500 font-medium">
                      <span>⚠️ Note:</span> {group.note}
                    </div>
                  )}
                </div>
                <div className={`text-muted transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </button>

              {/* Group Body */}
              {isOpen && (
                <div className="border-t border-line divide-y divide-line">
                  {items.length === 0 ? (
                    <div className="p-6 text-center text-[14px] text-muted">
                      No files currently in this group. Upload or move files here.
                    </div>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-hover/40"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <svg className="text-muted shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                          </svg>
                          <span className={`text-[14px] font-medium font-mono ${item.enabled ? "text-ink" : "text-muted line-through"}`}>
                            {item.slug}
                          </span>
                          <span className="text-[13px] text-ink/70">{formatBytes(item.bytes)}</span>
                          {item.chunk_count > 0 && (
                            <span className="text-[12.5px] font-mono text-ink/70">({item.chunk_count} chunks)</span>
                          )}
                        </div>

                        {/* Actions: On/Off, Edit, Re-index, Move Group, Delete */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleToggleEnabled(item)}
                            className={`rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium transition ${
                              item.enabled ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-2 text-muted"
                            }`}
                          >
                            {item.enabled ? "On" : "Off"}
                          </button>

                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => openEditor(item)}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-hover"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleReindex(item.id)}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-hover"
                          >
                            Re-index
                          </button>

                          <select
                            value={group.id}
                            disabled={busyId === item.id}
                            onChange={(e) => handleMove(item.id, e.target.value)}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                          >
                            {GROUPS.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleDelete(item)}
                            className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-danger hover:bg-danger/10"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Upload Modal */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-ink">Upload Document</h2>
            <p className="mt-1 text-[13.5px] text-ink/75">Upload markdown (.md) documents to sync with the RAG knowledge base.</p>
            <form onSubmit={handleUpload} className="mt-4 space-y-4">
              <div>
                <label className="block text-[13.5px] font-medium text-ink mb-1.5">Choose .md File (optional)</label>
                <input
                  type="file"
                  accept=".md,text/markdown,text/plain"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setFileName(f.name);
                    setFileContent(await f.text());
                  }}
                  className="w-full text-[13.5px] text-ink/80"
                />
              </div>

              <div>
                <label className="block text-[13.5px] font-medium text-ink mb-1.5">File Name</label>
                <input
                  type="text"
                  placeholder="e.g. silver_award_guidelines.md"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[14px] text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
                  required
                />
              </div>

              <div>
                <label className="block text-[13.5px] font-medium text-ink mb-1.5">Target Category Group</label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[14px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  {GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[13.5px] font-medium text-ink mb-1.5">Markdown Content</label>
                <textarea
                  rows={6}
                  placeholder="# Heading&#10;Write or paste markdown content..."
                  value={fileContent}
                  onChange={(e) => setFileContent(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface-2 p-3.5 text-[14px] font-mono text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-[13.5px] font-medium text-ink/75 hover:bg-hover hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="rounded-xl bg-accent px-5 py-2 text-[13.5px] font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
                >
                  {uploading ? "Indexing..." : "Upload & Sync"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-semibold text-ink font-mono">{editingDoc.slug}</h2>
            <textarea
              rows={14}
              value={editingDoc.content}
              onChange={(e) => setEditingDoc({ ...editingDoc, content: e.target.value })}
              className="w-full rounded-xl border border-line bg-surface-2 p-4 text-[14px] font-mono leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="rounded-xl px-4 py-2 text-[13.5px] font-medium text-ink/75 hover:bg-hover hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdit}
                className="rounded-xl bg-accent px-5 py-2 text-[13.5px] font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
              >
                {savingEdit ? "Re-indexing..." : "Save & Re-index"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
