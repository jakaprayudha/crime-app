"use client";

import { useEffect } from "react";

/** Mendaftarkan service worker mode luring. */
export function DaftarSw() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
