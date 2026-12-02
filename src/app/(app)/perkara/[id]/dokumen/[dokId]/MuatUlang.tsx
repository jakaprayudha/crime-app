"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Muat ulang data halaman berkala selama OCR/screening masih berjalan (hasil screening muncul tanpa refresh manual). */
export function MuatUlang({ detik = 4, batas = 45 }: { detik?: number; batas?: number }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => { if (++n > batas) clearInterval(t); else router.refresh(); }, detik * 1000);
    return () => clearInterval(t);
  }, [router, detik, batas]);
  return null;
}
