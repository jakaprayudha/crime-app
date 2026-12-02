"use client";

import { useEffect } from "react";

/** Mendaftarkan service worker mode luring (produksi saja; di `next dev` dibersihkan oleh SKRIP_BERSIH_SW). */
export function DaftarSw() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
