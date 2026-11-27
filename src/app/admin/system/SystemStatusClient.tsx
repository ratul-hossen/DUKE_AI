"use client";

import { useState } from "react";
import type { KeyPoolSummary } from "@/lib/keys";

interface SystemData {
  database: {
    configured: boolean;
    connected: boolean;
    latencyMs: number | null;
    documentCount: number;
    enabledCount: number;
    chunkCount: number;
    embeddedChunks: number;
  };
  keyPools: KeyPoolSummary[];
  liveModels: { gemini: string[]; groq: string[] } | null;
}

export function SystemStatusClient({ initial }: { initial: SystemData }) {
  const [data, setData] = useState<SystemData>(initial);
  const [checking, setChecking] = useState(false);

  const verifyModels = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/admin/system?verify=1");
      if (res.ok) {
        setData((await res.json()) as SystemData);
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex-1 space-y-6 p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">System Status &amp; Environment</h1>
          <p className="text-sm text-muted">Real-time Neon DB stats, API key rotation pools, and live model verification.</p>
        </div>
        <button
          onClick={verifyModels}
          disabled={checking}
          className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-on-accent transition hover:opacity-90 disabled:opacity-50"
        >
          {checking ? "Checking /models..." : "Verify Live /models"}
        </button>
      </div>

      {/* Database Card */}
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">Neon Postgres + pgvector</h2>
            <p className="text-xs text-muted">
              {data.database.connected
                ? `Connected (${data.database.latencyMs ?? 0} ms)`
                : data.database.configured
                ? "Configured, awaiting schema migration (npm run db:migrate)"
                : "Not configured (set DATABASE_URL in .env.local)"}
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
              data.database.connected
                ? "bg-emerald-500/10 text-emerald-400"
                : "bg-amber-500/10 text-amber-400"
            }`}
          >
            {data.database.connected ? "Connected" : "Offline"}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-muted">Documents</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">{data.database.documentCount}</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-muted">Enabled Docs</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">{data.database.enabledCount}</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-muted">Total Chunks</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">{data.database.chunkCount}</div>
          </div>
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <div className="text-muted">Embedded Chunks</div>
            <div className="mt-1 font-mono text-lg font-bold text-ink">{data.database.embeddedChunks}</div>
          </div>
        </div>
      </div>

      {/* Key Pools */}
      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <div className="p-6 border-b border-line">
          <h2 className="font-display text-base font-semibold text-ink">API Key Rotation Pools</h2>
          <p className="text-xs text-muted mt-1">Fallback cycle: Gemini &rarr; Gemini &rarr; Groq. Cooldowns are tracked in memory only.</p>
        </div>
        <div className="divide-y divide-line">
          {data.keyPools.map((pool) => (
            <div key={pool.provider} className="flex items-center justify-between p-4 px-6">
              <div>
                <div className="text-xs font-semibold uppercase text-ink">{pool.provider}</div>
                <div className="text-[11px] text-muted">
                  {pool.available} ready / {pool.coolingDown} cooling down
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
                  pool.total > 0 ? "bg-emerald-500/10 text-emerald-400" : "bg-surface-2 text-muted"
                }`}
              >
                {pool.total} {pool.total === 1 ? "key" : "keys"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Live Model Verification */}
      {data.liveModels && (
        <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-ink">Live Verified Free-Tier Models</h2>
          <div className="text-xs text-ink">
            <span className="font-semibold text-accent">Gemini: </span>
            {data.liveModels.gemini.length > 0 ? data.liveModels.gemini.join(", ") : "No active Gemini key / unreachable"}
          </div>
          <div className="text-xs text-ink">
            <span className="font-semibold text-accent">Groq: </span>
            {data.liveModels.groq.length > 0 ? data.liveModels.groq.join(", ") : "No active Groq key / unreachable"}
          </div>
        </div>
      )}
    </div>
  );
}
