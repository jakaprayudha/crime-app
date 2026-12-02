"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Tema = "sistem" | "terang" | "gelap";
const URUTAN: Tema[] = ["sistem", "terang", "gelap"];
const LABEL: Record<Tema, string> = { sistem: "Tema: ikuti sistem", terang: "Tema: terang", gelap: "Tema: gelap" };
const IKON = { sistem: Monitor, terang: Sun, gelap: Moon } as const;


export function TombolTema({ className = "" }: { className?: string }) {
  const [tema, setTema] = useState<Tema>("sistem");
  useEffect(() => {
    try { const t = localStorage.getItem("tema"); if (t === "gelap" || t === "terang") setTema(t); } catch {}
  }, []);

  function ganti() {
    const baru = URUTAN[(URUTAN.indexOf(tema) + 1) % URUTAN.length];
    setTema(baru);
    try { if (baru === "sistem") localStorage.removeItem("tema"); else localStorage.setItem("tema", baru); } catch {}
    if (baru === "sistem") delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = baru;
  }

  const Ikon = IKON[tema];
  return (
    <button
      type="button"
      onClick={ganti}
      title={`${LABEL[tema]} (klik untuk mengganti)`}
      aria-label={`${LABEL[tema]}. Klik untuk mengganti.`}
      className={`grid h-10 w-10 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 ${className}`}
    >
      <Ikon aria-hidden className="h-5 w-5" strokeWidth={1.9} />
    </button>
  );
}
