import { auth, isAdminSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { buildSystemPrompt, loadIdentity } from "@/lib/rag";
import { IdentityEditor } from "./IdentityEditor";

export const dynamic = "force-dynamic";

export default async function AdminIdentityPage() {
  const session = await auth();
  if (!isAdminSession(session)) redirect("/admin/login");

  const identity = await loadIdentity(true);
  const promptPreview = buildSystemPrompt(identity, []);

  return (
    <AdminShell session={session}>
      <IdentityEditor initialIdentity={identity} initialPromptPreview={promptPreview} />
    </AdminShell>
  );
}
