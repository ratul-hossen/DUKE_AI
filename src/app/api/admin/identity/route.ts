import { NextResponse } from "next/server";
import { getAdminSql } from "@/lib/db";
import { requireAdmin, badRequest, serverError, byteLength } from "@/lib/adminApi";
import { buildSystemPrompt, loadIdentity } from "@/lib/rag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const identity = await loadIdentity(true);
  return NextResponse.json({
    identity,
    promptPreview: buildSystemPrompt(identity, []),
  });
}

export async function PUT(req: Request) {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json(
      { error: "Database not configured. Set DATABASE_URL (or ADMIN_DATABASE_URL)." },
      { status: 503 }
    );
  }

  try {
    const raw = await req.text();
    if (byteLength(raw) > 512_000) {
      return NextResponse.json({ error: "Identity payload is too large (max 512 KB)." }, { status: 413 });
    }

    const body = JSON.parse(raw) as { identity?: Record<string, unknown> };
    if (!body.identity || typeof body.identity !== "object" || Array.isArray(body.identity)) {
      return badRequest("Invalid identity payload.");
    }

    await sql`
      INSERT INTO settings (key, value, updated_at)
      VALUES ('identity', ${JSON.stringify(body.identity)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `;

    return NextResponse.json({
      ok: true,
      identity: body.identity,
      promptPreview: buildSystemPrompt(body.identity, []),
    });
  } catch (err) {
    if (err instanceof SyntaxError) return badRequest("Identity must be valid JSON.");
    return serverError(err, "Failed to save identity");
  }
}
