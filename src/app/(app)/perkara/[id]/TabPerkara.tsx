"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function TabPerkara({ id, tab }: { id: string; tab: [string, string][] }) {
  const path = usePathname();
  const aktif = (href: string) => (href === `/perkara/${id}` ? path === href : path.startsWith(href) || (href.endsWith("/berkas") && path.includes("/dokumen/")));
  return (
    <nav className="mb-5 flex gap-1 border-b border-slate-200 text-sm">
      {tab.map(([href, label]) => (
        <Link key={href} href={href} className={`-mb-px border-b-2 px-3 py-2 ${aktif(href) ? "border-slate-900 font-medium text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
