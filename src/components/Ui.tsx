/** Komponen tampilan bersama (server-safe). */
import { AlertTriangle, CircleAlert, Info } from "lucide-react";

export function Kartu({ judul, children, aksi }: { judul?: React.ReactNode; children: React.ReactNode; aksi?: React.ReactNode }) {
  return (
    <section className="kartu p-5">
      {(judul || aksi) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {judul && <h2 className="text-[0.95rem] font-semibold text-slate-900">{judul}</h2>}
          {aksi}
        </div>
      )}
      {children}
    </section>
  );
}

const WARNA = {
  abu: "bg-slate-100 text-slate-700 ring-slate-200",
  hijau: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  kuning: "bg-amber-50 text-amber-800 ring-amber-200",
  merah: "bg-red-50 text-red-700 ring-red-200",
  biru: "bg-brand-50 text-brand-700 ring-brand-200",
} as const;

const TITIK = { abu: "bg-slate-400", hijau: "bg-emerald-500", kuning: "bg-amber-500", merah: "bg-red-500", biru: "bg-brand-500" } as const;

export function Lencana({ warna = "abu", children }: { warna?: keyof typeof WARNA; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${WARNA[warna]}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${TITIK[warna]}`} />
      {children}
    </span>
  );
}

export function Tabel({ kepala, children }: { kepala: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="kartu overflow-x-auto">
      <table className="w-full text-left text-sm [&_tbody_tr:hover]:bg-slate-50/70 [&_tbody_tr]:transition-colors">
        <thead className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500">
          <tr>{kepala.map((k, i) => <th key={i} className="whitespace-nowrap px-4 py-2.5">{k}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Peringatan({ children, warna = "kuning" }: { children: React.ReactNode; warna?: "kuning" | "merah" | "biru" }) {
  const k = {
    kuning: "bg-amber-50 text-amber-900 ring-amber-200/80",
    merah: "bg-red-50 text-red-800 ring-red-200/80",
    biru: "bg-brand-50 text-brand-900 ring-brand-200/80",
  }[warna];
  const Ikon = warna === "merah" ? CircleAlert : warna === "biru" ? Info : AlertTriangle;
  return (
    <div className={`flex gap-2.5 rounded-xl px-3.5 py-2.5 text-sm ring-1 ring-inset ${k}`}>
      <Ikon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Judul halaman standar: judul, keterangan, dan aksi di kanan. */
export function KepalaHalaman({ judul, ket, aksi }: { judul: React.ReactNode; ket?: React.ReactNode; aksi?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{judul}</h1>
        {ket && <p className="mt-1 text-sm text-slate-600">{ket}</p>}
      </div>
      {aksi && <div className="flex flex-wrap gap-2">{aksi}</div>}
    </div>
  );
}
