"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";

export interface UserSettings {
  showSidebar: boolean;
  autoOpenSearch: boolean;
  thinkingSound: boolean;
  theme: ThemeMode;
}

interface SettingsContextValue {
  settings: UserSettings;
  updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => void;
  loaded: boolean;
}

const SETTINGS_STORAGE_KEY = "duke_ai_settings";

const SettingsContext = createContext<SettingsContextValue | null>(null);

/** Apply data-theme to <html> based on the stored preference + system media query */
function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  if (theme === "dark") {
    root.setAttribute("data-theme", "dark");
  } else if (theme === "light") {
    root.setAttribute("data-theme", "light");
  } else {
    // "system" — let CSS handle it via prefers-color-scheme (remove explicit attr)
    root.removeAttribute("data-theme");
  }
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  // SSR-safe initial state (desktop defaults; adjusted immediately on client mount)
  const [settings, setSettings] = useState<UserSettings>({
    showSidebar: true,
    autoOpenSearch: true,
    thinkingSound: true,
    theme: "system",
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const isMobile = window.innerWidth < 768;
      const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<UserSettings>;
        const next: UserSettings = {
          showSidebar:
            typeof parsed.showSidebar === "boolean" ? parsed.showSidebar : !isMobile,
          autoOpenSearch:
            typeof parsed.autoOpenSearch === "boolean" ? parsed.autoOpenSearch : !isMobile,
          thinkingSound:
            typeof parsed.thinkingSound === "boolean" ? parsed.thinkingSound : !isMobile,
          theme:
            parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system"
              ? parsed.theme
              : "system",
        };
        setSettings(next);
        applyTheme(next.theme);
      } else {
        // Device-based defaults: Desktop → true, Mobile (<768px) → false
        const defaults: UserSettings = {
          showSidebar: !isMobile,
          autoOpenSearch: !isMobile,
          thinkingSound: !isMobile,
          theme: "system",
        };
        setSettings(defaults);
        applyTheme("system");
      }
    } catch {
      // Fallback: keep SSR defaults, apply system theme
      applyTheme("system");
    } finally {
      setLoaded(true);
    }
  }, []);

  const updateSetting = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      if (key === "theme") {
        applyTheme(value as ThemeMode);
      }
      return next;
    });
  };

  return (
    <SettingsContext.Provider value={{ settings, updateSetting, loaded }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return ctx;
}
