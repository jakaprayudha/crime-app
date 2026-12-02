import Link from "next/link";
import { sesiAktifAtauArahkan } from "@/lib/sesi";
import { PERAN_LIHAT_ATURAN_PENEMPATAN } from "@/lib/peran";

export default async function LayoutAturan({ children }: { children: React.ReactNode }) {
  const p = (await sesiAktifAtauArahkan()).pengguna;
  const tab = [
    ["/aturan", "Ringkasan"],
    ["/aturan/pasal", "Pasal"],
    ["/aturan/pemetaan", "Pemetaan lama → baru"],
    ["/aturan/denda", "Kategori denda"],
    ...(PERAN_LIHAT_ATURAN_PENEMPATAN.includes(p.peran) ? [["/aturan/penempatan", "Aturan penempatan room"]] : []),
  ];
  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-1 border-b border-slate-200 pb-2 text-sm">
        {tab.map(([href, label]) => (
          <Link key={href} href={href} className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100">{label}</Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
