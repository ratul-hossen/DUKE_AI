import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { KnowledgeManager } from "./KnowledgeManager";

export default async function AdminKnowledgePage() {
  const session = await auth();
  if (!session) redirect("/admin/login");

  return (
    <AdminShell session={session}>
      <KnowledgeManager />
    </AdminShell>
  );
}
