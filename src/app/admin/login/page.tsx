import {
  getAdminEmails,
  isAdminPasswordConfigured,
  isDevLoginEnabled,
  isGoogleAuthConfigured,
} from "@/lib/auth";
import { LoginPageClient } from "./LoginPageClient";

export const dynamic = "force-dynamic";

export default function AdminLoginPage() {
  return (
    <LoginPageClient
      devLoginEnabled={isDevLoginEnabled()}
      googleEnabled={isGoogleAuthConfigured()}
      passwordRequired={isAdminPasswordConfigured()}
      adminCount={getAdminEmails().length}
    />
  );
}
