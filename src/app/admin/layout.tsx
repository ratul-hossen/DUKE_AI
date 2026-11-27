import type { Metadata } from "next";
import { DEFAULT_BRANDING } from "@/lib/settings";

export const metadata: Metadata = {
  title: `Admin — ${DEFAULT_BRANDING.name}`,
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
