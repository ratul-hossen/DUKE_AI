import { NextResponse } from "next/server";
import { getAdminSql, isDatabaseConfigured } from "@/lib/db";
import { getKeyPoolSummary, verifyLiveModels } from "@/lib/keys";
import { requireAdmin } from "@/lib/adminApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const url = new URL(req.url);
  const verify = url.searchParams.get("verify") === "1";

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

  const liveModels = verify ? await verifyLiveModels() : null;

  return NextResponse.json(
    {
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
      liveModels,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
