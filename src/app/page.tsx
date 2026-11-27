import { ChatApp } from "@/components/ChatApp";
import { DEFAULT_BRANDING, DEFAULT_GREETING } from "@/lib/settings";

export default function Home() {
  return <ChatApp branding={DEFAULT_BRANDING} greeting={DEFAULT_GREETING} />;
}
