import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/branding";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Public read-only config endpoint.
 * Executes ONLY a SELECT query on `settings` (never writes).
 */
export async function GET() {
  const config = await loadConfig(false);
  return NextResponse.json(config, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
