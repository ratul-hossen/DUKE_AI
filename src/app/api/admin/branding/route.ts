import { NextResponse } from "next/server";
import { getAdminSql } from "@/lib/db";
import { requireAdmin, badRequest, serverError, byteLength } from "@/lib/adminApi";
import { loadConfig, normaliseBranding } from "@/lib/branding";
import { DEFAULT_GREETING } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdmin();
  if (guard.response) return guard.response;

  const config = await loadConfig(true);
  return NextResponse.json({
    branding: { ...config.branding, greeting: config.greeting },
    source: config.source,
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
    if (byteLength(raw) > 16_384) {
      return NextResponse.json({ error: "Branding payload is too large." }, { status: 413 });
    }

    const body = JSON.parse(raw) as { branding?: Record<string, unknown> };
    if (!body.branding || typeof body.branding !== "object" || Array.isArray(body.branding)) {
      return badRequest("Invalid branding payload.");
    }

    const branding = normaliseBranding(body.branding);
    const rawGreeting = body.branding.greeting;
    const greeting =
      typeof rawGreeting === "string" && rawGreeting.trim()
        ? rawGreeting.trim().slice(0, 300)
        : DEFAULT_GREETING;

    const value = {
      name: branding.name.slice(0, 80),
      tagline: branding.tagline.slice(0, 160),
      accent: branding.accent,
      avatar: "eagle",
      greeting,
    };

    await sql`
      INSERT INTO settings (key, value, updated_at)
      VALUES ('branding', ${JSON.stringify(value)}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
    `;

    return NextResponse.json({ ok: true, branding: value });
  } catch (err) {
    return serverError(err, "Failed to save branding");
  }
}
