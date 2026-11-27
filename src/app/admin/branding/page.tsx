import { auth, isAdminSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { loadConfig } from "@/lib/branding";
import { BrandingEditor } from "./BrandingEditor";

export const dynamic = "force-dynamic";

export default async function AdminBrandingPage() {
  const session = await auth();
  if (!isAdminSession(session)) redirect("/admin/login");

  const { branding, greeting } = await loadConfig(true);
  const initial = {
    name: branding.name,
    tagline: branding.tagline,
    accent: branding.accent,
    greeting,
  };

  return (
    <AdminShell session={session}>
      <BrandingEditor initialBranding={initial} />
    </AdminShell>
  );
}
