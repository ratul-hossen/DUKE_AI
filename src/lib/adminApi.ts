import { NextResponse } from "next/server";
import { auth, isAdminSession } from "./auth";

/**
 * Guard used by every `/api/admin/*` route handler.
 * The proxy already blocks anonymous requests, but authorisation is checked
 * again here so a future matcher change can never expose the admin API.
 */
export async function requireAdmin() {
  const session = await auth();
  if (!isAdminSession(session)) {
    return {
      session: null,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    } as const;
  }
  return { session, response: null } as const;
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function tooLarge(message = "Payload is too large") {
  return NextResponse.json({ error: message }, { status: 413 });
}

export function serverError(err: unknown, fallback = "Request failed") {
  const message = err instanceof Error ? err.message : fallback;
  return NextResponse.json({ error: message }, { status: 500 });
}

/** Rough byte size of a string without allocating a Buffer. */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function isValidCategory(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ["award_levels", "programme_sections", "policies_safeguarding", "general", "dsa"].includes(value)
  );
}

/** Slugs are database keys, never file paths, but keep them tidy. */
export function normaliseSlug(raw: string): string | null {
  const base = raw.trim().toLowerCase().replace(/\.md$/, "");
  if (!/^[a-z0-9][a-z0-9_-]{0,119}$/.test(base)) return null;
  return `${base}.md`;
}
