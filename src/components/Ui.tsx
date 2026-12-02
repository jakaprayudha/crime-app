/** Komponen tampilan sederhana (server-safe). */
export function Kartu({ judul, children, aksi }: { judul?: React.ReactNode; children: React.ReactNode; aksi?: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
      {(judul || aksi) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {judul && <h2 className="font-medium">{judul}</h2>}
          {aksi}
        </div>
      )}
      {children}
    </section>
  );
}

const WARNA = {
  abu: "bg-slate-100 text-slate-700",
  hijau: "bg-green-100 text-green-800",
  kuning: "bg-amber-100 text-amber-800",
  merah: "bg-red-100 text-red-800",
  biru: "bg-blue-100 text-blue-800",
} as const;

export function Lencana({ warna = "abu", children }: { warna?: keyof typeof WARNA; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${WARNA[warna]}`}>{children}</span>;
}

export function Tabel({ kepala, children }: { kepala: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>{kepala.map((k, i) => <th key={i} className="px-4 py-2">{k}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Peringatan({ children, warna = "kuning" }: { children: React.ReactNode; warna?: "kuning" | "merah" | "biru" }) {
  const k = { kuning: "bg-amber-50 text-amber-900 ring-amber-200", merah: "bg-red-50 text-red-800 ring-red-200", biru: "bg-blue-50 text-blue-900 ring-blue-200" }[warna];
  return <div className={`rounded-md px-3 py-2 text-sm ring-1 ${k}`}>{children}</div>;
}
