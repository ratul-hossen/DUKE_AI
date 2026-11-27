import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminSql } from "@/lib/db";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "@/lib/settings";
import { BrandingEditor } from "./BrandingEditor";

export default async function AdminBrandingPage() {
  const session = await auth();
  if (!session) redirect("/admin/login");

  let initial = {
    name: DEFAULT_BRANDING.name,
    tagline: DEFAULT_BRANDING.tagline,
    accent: DEFAULT_BRANDING.accent,
    greeting: DEFAULT_GREETING,
  };

  const sql = getAdminSql();
  if (sql) {
    try {
      const rows = await sql`SELECT value FROM settings WHERE key = 'branding' LIMIT 1`;
      if (rows.length > 0 && rows[0].value) {
        const val = rows[0].value as Record<string, unknown>;
        initial = {
          name: typeof val.name === "string" ? val.name : initial.name,
          tagline: typeof val.tagline === "string" ? val.tagline : initial.tagline,
          accent: typeof val.accent === "string" ? val.accent : initial.accent,
          greeting: typeof val.greeting === "string" ? val.greeting : initial.greeting,
        };
      }
    } catch {
      // use defaults
    }
  }

  return (
    <AdminShell session={session}>
      <BrandingEditor initialBranding={initial} />
    </AdminShell>
  );
}
