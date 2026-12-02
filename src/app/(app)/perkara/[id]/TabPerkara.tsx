"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function TabPerkara({ id, tab }: { id: string; tab: [string, string][] }) {
  const path = usePathname();
  const aktif = (href: string) => (href === `/perkara/${id}` ? path === href : path.startsWith(href) || (href.endsWith("/berkas") && path.includes("/dokumen/")));
  return (
    <nav className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 text-sm [scrollbar-width:none] sm:mx-0 sm:px-0" aria-label="Bagian perkara">
      {tab.map(([href, label]) => (
        <Link key={href} href={href} aria-current={aktif(href) ? "page" : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 transition-colors ${aktif(href) ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
