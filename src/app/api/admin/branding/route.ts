import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getAdminSql } from "@/lib/db";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "@/lib/settings";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sql = getAdminSql();
  if (sql) {
    try {
      const rows = await sql`SELECT value FROM settings WHERE key = 'branding' LIMIT 1`;
      if (rows.length > 0 && rows[0].value) {
        return NextResponse.json({ branding: rows[0].value });
      }
    } catch {
      // fallback below
    }
  }

  return NextResponse.json({ branding: { ...DEFAULT_BRANDING, greeting: DEFAULT_GREETING } });
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sql = getAdminSql();
  if (!sql) {
    return NextResponse.json({ error: "Database not configured (DATABASE_URL missing)" }, { status: 503 });
  }

  try {
    const body = (await req.json()) as { branding?: Record<string, unknown> };
    if (!body.branding || typeof body.branding !== "object") {
      return NextResponse.json({ error: "Invalid branding payload" }, { status: 400 });
    }

    await sql`
      INSERT INTO settings (key, value, updated_at)
      VALUES ('branding', ${JSON.stringify(body.branding)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `;

    return NextResponse.json({ ok: true, branding: body.branding });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to save" }, { status: 500 });
  }
}
