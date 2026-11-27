import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { DEFAULT_BRANDING } from "@/lib/settings";
import { onAccent } from "@/lib/color";
import { SettingsProvider } from "@/lib/settingsContext";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  ),
  title: `${DEFAULT_BRANDING.name} — ${DEFAULT_BRANDING.tagline}`,
  description: DEFAULT_BRANDING.tagline,
  applicationName: DEFAULT_BRANDING.name,
  appleWebApp: {
    capable: true,
    title: DEFAULT_BRANDING.name,
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-16.png",  sizes: "16x16",   type: "image/png" },
      { url: "/icons/icon-32.png",  sizes: "32x32",   type: "image/png" },
      { url: "/icons/icon-48.png",  sizes: "48x48",   type: "image/png" },
      { url: "/icons/icon-64.png",  sizes: "64x64",   type: "image/png" },
      { url: "/icons/icon-96.png",  sizes: "96x96",   type: "image/png" },
      { url: "/icons/icon-128.png", sizes: "128x128", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-256.png", sizes: "256x256", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/favicon.ico",  rel: "shortcut icon" },
    ],
    apple: { url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" },
    shortcut: "/icons/favicon.ico",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      style={
        {
          "--accent": DEFAULT_BRANDING.accent,
          "--on-accent": onAccent(DEFAULT_BRANDING.accent),
        } as React.CSSProperties
      }
    >
      <body>
        {/*
          Runs synchronously before React hydration — sets data-theme on <html>
          from localStorage so there is zero flash of wrong theme on load.
          next/script beforeInteractive is the correct App Router way to inject
          a blocking inline script without React's "script tag" console warning.
        */}
        <Script id="theme-init" strategy="beforeInteractive">{`
(function(){
  try {
    var t = JSON.parse(localStorage.getItem('duke_ai_settings') || '{}').theme;
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch(e) {}
})();
        `}</Script>
        <SettingsProvider>{children}</SettingsProvider>
      </body>
    </html>
  );
}
