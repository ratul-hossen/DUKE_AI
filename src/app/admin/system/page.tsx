import { auth, isAdminSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { ensureDatabaseReady } from "@/lib/bootstrap";
import { getAdminSql, isDatabaseConfigured } from "@/lib/db";
import { getKeyPoolSummary } from "@/lib/keys";
import { SystemStatusClient } from "./SystemStatusClient";

export const dynamic = "force-dynamic";

export default async function AdminSystemPage() {
  const session = await auth();
  if (!isAdminSession(session)) redirect("/admin/login");
  await ensureDatabaseReady();

  const dbConfigured = isDatabaseConfigured();
  let dbConnected = false;
  let documentCount = 0;
  let enabledCount = 0;
  let chunkCount = 0;
  let embeddedChunks = 0;
  let dbLatencyMs: number | null = null;

  const sql = getAdminSql();
  if (sql) {
    try {
      const t0 = Date.now();
      const docStats = await sql`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE enabled)::int AS enabled
        FROM documents
      `;
      const chunkStats = await sql`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS embedded
        FROM chunks
      `;
      dbLatencyMs = Date.now() - t0;
      dbConnected = true;
      documentCount = Number(docStats[0]?.total || 0);
      enabledCount = Number(docStats[0]?.enabled || 0);
      chunkCount = Number(chunkStats[0]?.total || 0);
      embeddedChunks = Number(chunkStats[0]?.embedded || 0);
    } catch {
      dbConnected = false;
    }
  }

  return (
    <AdminShell session={session}>
      <SystemStatusClient
        initial={{
          database: {
            configured: dbConfigured,
            connected: dbConnected,
            latencyMs: dbLatencyMs,
            documentCount,
            enabledCount,
            chunkCount,
            embeddedChunks,
          },
          keyPools: getKeyPoolSummary(),
          liveModels: null,
        }}
      />
    </AdminShell>
  );
}
