import type { Metadata } from "next";
import { DEFAULT_BRANDING } from "@/lib/settings";
import "../../app/globals.css";

export const metadata: Metadata = {
  title: `Admin — ${DEFAULT_BRANDING.name}`,
  robots: "noindex,nofollow",
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
