import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminSql } from "@/lib/db";
import { getKeyPoolSummary } from "@/lib/keys";
import { loadIdentity } from "@/lib/rag";
import Link from "next/link";

export default async function AdminDashboardPage() {
  const session = await auth();
  if (!session) redirect("/admin/login");

  let docCount = 0;
  let chunkCount = 0;
  let dbStatus = "Not Configured";
  const categoryCounts: Record<string, number> = {
    award_levels: 0,
    programme_sections: 0,
    policies_safeguarding: 0,
    general: 0,
    dsa: 0,
  };

  const sql = getAdminSql();
  if (sql) {
    try {
      const catRows = await sql`SELECT category, COUNT(*)::int AS cnt FROM documents GROUP BY category`;
      for (const r of catRows) {
        const cat = String(r.category);
        const cnt = Number(r.cnt);
        categoryCounts[cat] = cnt;
        docCount += cnt;
      }
      const cRows = await sql`SELECT COUNT(*)::int AS cnt FROM chunks`;
      chunkCount = Number(cRows[0]?.cnt || 0);
      dbStatus = "Connected";
    } catch {
      dbStatus = "Schema Pending (run db:migrate)";
    }
  }

  const pools = getKeyPoolSummary();
  const totalKeys = pools.reduce((a, p) => a + p.total, 0);
  const identity = await loadIdentity();
  const idObj = (identity.duke_ai_identity as Record<string, unknown>) || {};

  const stats = [
    { label: "Knowledge Files", value: String(docCount), change: dbStatus, link: "/admin/knowledge" },
    { label: "Indexed Chunks", value: String(chunkCount), change: "Hybrid vector + tsvector", link: "/admin/knowledge" },
    { label: "Configured API Keys", value: String(totalKeys), change: "Gemini + Groq + Tavily", link: "/admin/system" },
    { label: "Branding", value: String(idObj.name || "Duke AI"), change: "Eagle 3D active", link: "/admin/branding" },
  ];

  return (
    <AdminShell session={session}>
      <div className="flex-1 space-y-6 p-8">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Dashboard</h1>
          <p className="text-sm text-muted">Welcome back, {session.user?.name || "Admin"}. System overview and quick status.</p>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Link
              key={s.label}
              href={s.link}
              className="rounded-2xl border border-line bg-surface p-5 transition hover:border-line/80 hover:bg-surface-2"
            >
              <div className="text-xs font-medium text-muted">{s.label}</div>
              <div className="mt-2 font-display text-2xl font-bold text-ink">{s.value}</div>
              <div className="mt-1 text-xs text-accent">{s.change}</div>
            </Link>
          ))}
        </div>

        {/* Quick Action Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">Knowledge Base Overview</h2>
            <p className="mt-1 text-xs text-muted">{docCount} documents organized into DofE categories.</p>
            <div className="mt-4 space-y-2 text-xs text-ink/80">
              <div className="flex justify-between border-b border-line pb-2">
                <span>Award Levels (Bronze, Silver, Gold, Direct Gold)</span>
                <span className="font-mono text-accent">{categoryCounts.award_levels} files</span>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <span>Programme Sections</span>
                <span className="font-mono text-accent">{categoryCounts.programme_sections} files</span>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <span>Policies &amp; Safeguarding</span>
                <span className="font-mono text-accent">{categoryCounts.policies_safeguarding} files</span>
              </div>
              <div className="flex justify-between border-b border-line pb-2">
                <span>General (FAQ, History, Governance, Roles)</span>
                <span className="font-mono text-accent">{categoryCounts.general} files</span>
              </div>
              <div className="flex justify-between pt-1">
                <span>Office of Students&apos; Affairs (DSA, DIU)</span>
                <span className="font-mono text-accent">{categoryCounts.dsa} files</span>
              </div>
            </div>
            <div className="mt-5">
              <Link
                href="/admin/knowledge"
                className="inline-flex items-center text-xs font-semibold text-accent hover:underline"
              >
                Manage Knowledge Files &rarr;
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-base font-semibold text-ink">Active Persona &amp; Identity</h2>
            <p className="mt-1 text-xs text-muted">The assistant identity configured for chat responses.</p>
            <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3 text-xs leading-relaxed text-muted">
              &quot;{String(idObj.description || "Duke AI — The Duke of Edinburgh's Award Programme Assistant.")}&quot;
            </div>
            <div className="mt-5">
              <Link
                href="/admin/identity"
                className="inline-flex items-center text-xs font-semibold text-accent hover:underline"
              >
                Edit Identity &amp; System Prompt &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
