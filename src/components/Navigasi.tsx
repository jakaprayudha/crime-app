"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Building2, ClipboardCheck, FolderOpen, Gauge, GraduationCap, Handshake, Hash, House, KeyRound, LayoutDashboard,
  Menu, Network, Scale, ScanLine, ScrollText, ShieldCheck, Shuffle, Users, WifiOff, X, ChartColumn, Landmark,
} from "lucide-react";

const IKON = {
  beranda: House, dasbor: LayoutDashboard, perkara: FolderOpen, portalAhli: GraduationCap, ahli: Users, bb: ScanLine,
  triase: Shuffle, room: Building2, aturan: Scale, penomoran: Hash, kepatuhan: ShieldCheck, pendukung: Handshake,
  luring: WifiOff, wassidik: ClipboardCheck, kinerja: ChartColumn, integrasi: Network, audit: ScrollText, akun: KeyRound, gauge: Gauge,
} as const;

export type ItemMenu = { href: string; label: string; ikon: keyof typeof IKON; grup: string };

function DaftarMenu({ menu, tutup }: { menu: ItemMenu[]; tutup?: () => void }) {
  const path = usePathname();
  // Menu paling spesifik yang cocok dengan path aktif (mis. /laporan/kepatuhan vs /laporan)
  const cocok = menu.filter((m) => path === m.href || path.startsWith(m.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const grup = [...new Set(menu.map((m) => m.grup))];
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Menu utama">
      {grup.map((g) => (
        <div key={g}>
          <p className="px-3 pb-1.5 text-[0.7rem] font-semibold uppercase tracking-wider text-slate-400">{g}</p>
          <ul className="space-y-0.5">
            {menu.filter((m) => m.grup === g).map((m) => {
              const Ikon = IKON[m.ikon];
              const aktif = m.href === cocok;
              return (
                <li key={m.href}>
                  <Link
                    href={m.href}
                    onClick={tutup}
                    aria-current={aktif ? "page" : undefined}
                    className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                      aktif ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Ikon aria-hidden className={`h-[1.1rem] w-[1.1rem] shrink-0 ${aktif ? "text-brand-600" : "text-slate-400 group-hover:text-slate-600"}`} strokeWidth={1.9} />
                    <span className="truncate">{m.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Merek() {
  return (
    <Link href="/beranda" className="flex items-center gap-2.5">
      <span className="skema-asli grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-sm">
        <Landmark aria-hidden className="h-4 w-4" strokeWidth={2.2} />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight text-slate-900">Berkas Perkara</span>
        <span className="block text-[0.7rem] text-slate-500">Sistem manajemen penyidikan</span>
      </span>
    </Link>
  );
}

/** Sidebar desktop + laci navigasi seluler. */
export function Navigasi({ menu, kaki }: { menu: ItemMenu[]; kaki: React.ReactNode }) {
  const [buka, setBuka] = useState(false);
  const path = usePathname();
  useEffect(() => setBuka(false), [path]);
  useEffect(() => {
    if (!buka) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBuka(false);
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [buka]);

  return (
    <>
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/80 bg-permukaan lg:flex">
        <div className="flex h-16 items-center px-5"><Merek /></div>
        <DaftarMenu menu={menu} />
        <div className="border-t border-slate-100 p-3">{kaki}</div>
      </aside>

      {/* Tombol buka menu (seluler) */}
      <button
        type="button"
        onClick={() => setBuka(true)}
        className="fixed left-3 top-3 z-40 grid h-10 w-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
        aria-label="Buka menu"
        aria-expanded={buka}
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Laci seluler */}
      <div className={`fixed inset-0 z-50 lg:hidden ${buka ? "" : "pointer-events-none"}`} aria-hidden={!buka}>
        <div onClick={() => setBuka(false)} className={`absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity ${buka ? "opacity-100" : "opacity-0"}`} />
        <aside className={`absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-permukaan shadow-2xl transition-transform duration-200 ${buka ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex h-16 items-center justify-between px-5">
            <Merek />
            <button type="button" onClick={() => setBuka(false)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Tutup menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          <DaftarMenu menu={menu} tutup={() => setBuka(false)} />
          <div className="border-t border-slate-100 p-3">{kaki}</div>
        </aside>
      </div>
    </>
  );
}
