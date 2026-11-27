import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

function isValidPostgresUrl(url: string | undefined): url is string {
  if (!url) return false;
  if (url.includes("ep-xyz") || url.includes("user:password")) return false;
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

let cachedPublicSql: NeonQueryFunction<false, false> | null = null;
let cachedAdminSql: NeonQueryFunction<false, false> | null = null;

/**
 * Read-only Neon SQL client for public routes (/, /api/chat, /api/config).
 * Never executes writes. Returns null if DATABASE_URL is not configured.
 */
export function getPublicSql(): NeonQueryFunction<false, false> | null {
  if (cachedPublicSql) return cachedPublicSql;
  const url = process.env.DATABASE_URL;
  if (!isValidPostgresUrl(url)) return null;
  cachedPublicSql = neon(url);
  return cachedPublicSql;
}

/**
 * Admin Neon SQL client for /api/admin/* and CLI scripts (migrate/seed).
 * Uses ADMIN_DATABASE_URL if set, otherwise falls back to DATABASE_URL.
 */
export function getAdminSql(): NeonQueryFunction<false, false> | null {
  if (cachedAdminSql) return cachedAdminSql;
  const url = process.env.ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  if (!isValidPostgresUrl(url)) return null;
  cachedAdminSql = neon(url);
  return cachedAdminSql;
}

export function isDatabaseConfigured(): boolean {
  return isValidPostgresUrl(process.env.DATABASE_URL) || isValidPostgresUrl(process.env.ADMIN_DATABASE_URL);
}
