import { NextResponse } from "next/server";
import { getPublicSql } from "@/lib/db";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "@/lib/settings";

/**
 * Public read-only config endpoint.
 * Executes ONLY a SELECT query on `settings` (never writes).
 */
export async function GET() {
  try {
    const sql = getPublicSql();
    if (!sql) {
      return NextResponse.json({
        branding: DEFAULT_BRANDING,
        greeting: DEFAULT_GREETING,
        source: "fallback",
      });
    }

    const rows = await sql`SELECT value FROM settings WHERE key = 'branding' LIMIT 1`;
    if (rows.length > 0 && rows[0].value) {
      const val = rows[0].value as Record<string, unknown>;
      return NextResponse.json({
        branding: {
          name: typeof val.name === "string" ? val.name : DEFAULT_BRANDING.name,
          tagline: typeof val.tagline === "string" ? val.tagline : DEFAULT_BRANDING.tagline,
          accent: typeof val.accent === "string" ? val.accent : DEFAULT_BRANDING.accent,
          avatar: "eagle",
        },
        greeting: typeof val.greeting === "string" ? val.greeting : DEFAULT_GREETING,
        source: "database",
      });
    }
  } catch {
    // Fallback cleanly if DB tables aren't migrated yet
  }

  return NextResponse.json({
    branding: DEFAULT_BRANDING,
    greeting: DEFAULT_GREETING,
    source: "fallback",
  });
}
