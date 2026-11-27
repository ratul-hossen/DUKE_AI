import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getAdminSql, isDatabaseConfigured } from "@/lib/db";
import { getKeyPoolSummary, verifyLiveModels } from "@/lib/keys";

export async function GET(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
      documentCount = (docStats[0]?.total as number) || 0;
      enabledCount = (docStats[0]?.enabled as number) || 0;
      chunkCount = (chunkStats[0]?.total as number) || 0;
      embeddedChunks = (chunkStats[0]?.embedded as number) || 0;
    } catch {
      dbConnected = false;
    }
  }

  const keyPools = getKeyPoolSummary();
  const liveModels = verify ? await verifyLiveModels() : null;

  return NextResponse.json({
    database: {
      configured: dbConfigured,
      connected: dbConnected,
      latencyMs: dbLatencyMs,
      documentCount,
      enabledCount,
      chunkCount,
      embeddedChunks,
    },
    keyPools,
    liveModels,
  });
}
