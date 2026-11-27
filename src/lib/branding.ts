import { getAdminSql, getPublicSql } from "./db";
import { DEFAULT_BRANDING, DEFAULT_GREETING, type Branding } from "./settings";

export interface PublicConfig {
  branding: Branding;
  greeting: string;
  source: "database" | "fallback";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Normalise a JSONB branding row, falling back field by field. */
export function normaliseBranding(value: unknown): Branding {
  const val = isRecord(value) ? value : {};
  return {
    name: typeof val.name === "string" && val.name.trim() ? val.name.trim() : DEFAULT_BRANDING.name,
    tagline:
      typeof val.tagline === "string" && val.tagline.trim()
        ? val.tagline.trim()
        : DEFAULT_BRANDING.tagline,
    accent:
      typeof val.accent === "string" && /^#[0-9a-f]{6}$/i.test(val.accent.trim())
        ? val.accent.trim()
        : DEFAULT_BRANDING.accent,
    avatar: "eagle",
    imageDataUrl: "",
  };
}

/**
 * Read branding + greeting from `settings` (SELECT only).
 * Admin pages pass `useAdmin = true`.
 */
export async function loadConfig(useAdmin = false): Promise<PublicConfig> {
  const sql = useAdmin ? getAdminSql() : getPublicSql();
  if (sql) {
    try {
      const rows = await sql`SELECT value FROM settings WHERE key = 'branding' LIMIT 1`;
      if (rows.length > 0 && rows[0].value) {
        const value = rows[0].value;
        const branding = normaliseBranding(value);
        const greeting =
          isRecord(value) && typeof value.greeting === "string" && value.greeting.trim()
            ? value.greeting.trim()
            : DEFAULT_GREETING;
        return { branding, greeting, source: "database" };
      }
    } catch {
      // Tables may not exist yet — use defaults.
    }
  }

  return {
    branding: { ...DEFAULT_BRANDING },
    greeting: DEFAULT_GREETING,
    source: "fallback",
  };
}
