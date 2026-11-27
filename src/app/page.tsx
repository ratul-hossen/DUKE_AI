import type { Metadata } from "next";
import { ChatApp } from "@/components/ChatApp";
import { loadConfig } from "@/lib/branding";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await loadConfig(false);
  return {
    title: `${branding.name} — ${branding.tagline}`,
    description: branding.tagline,
  };
}

export default async function Home() {
  const { branding, greeting } = await loadConfig(false);
  return <ChatApp branding={branding} greeting={greeting} />;
}
