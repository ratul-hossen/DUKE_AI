"use client";

import { useEffect, useState } from "react";

/**
 * Returns true when the viewport width is < 768 px.
 * - SSR-safe: always returns false on the server.
 * - Snapshot at mount only (no resize listener) — avoids layout jump when
 *   the user rotates the device mid-conversation.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(window.innerWidth < 768);
  }, []);

  return isMobile;
}
