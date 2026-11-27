import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getAdminSql } from "@/lib/db";
import { buildSystemPrompt, loadIdentity } from "@/lib/rag";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const identity = await loadIdentity();
  const promptPreview = buildSystemPrompt(identity, []);
  return NextResponse.json({ identity, promptPreview });
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured (DATABASE_URL missing)" }, { status: 503 });
  }

  try {
    const body = (await req.json()) as { identity?: Record<string, unknown> };
    if (!body.identity || typeof body.identity !== "object") {
      return NextResponse.json({ error: "Invalid identity payload" }, { status: 400 });
    }

    await sql`
      INSERT INTO settings (key, value, updated_at)
      VALUES ('identity', ${JSON.stringify(body.identity)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `;

    const promptPreview = buildSystemPrompt(body.identity, []);
    return NextResponse.json({ ok: true, identity: body.identity, promptPreview });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to save" }, { status: 500 });
  }
}
