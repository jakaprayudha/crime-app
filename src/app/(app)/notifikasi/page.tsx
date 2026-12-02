import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { FormAksi } from "@/components/FormAksi";
import { Lencana } from "@/components/Ui";
import { tandaiSemuaAksi } from "./actions";

export default async function HalamanNotifikasi() {
  const p = await bukaHalaman("/notifikasi");
  const daftar = await db.notifikasi.findMany({ where: { penggunaId: p.id }, orderBy: { dibuatPada: "desc" }, take: 200 });
  const belum = daftar.filter((n) => !n.dibaca).length;
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Notifikasi</h1>
        {belum > 0 && <FormAksi aksi={tandaiSemuaAksi} tombol="Tandai semua dibaca" varian="sekunder" className="" />}
      </div>
      {daftar.length === 0 && <p className="text-sm text-slate-500">Belum ada notifikasi.</p>}
      <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
        {daftar.map((n) => (
          <li key={n.id}>
            <a href={`/notifikasi/${n.id}`} className={`block px-4 py-3 hover:bg-slate-50 ${n.dibaca ? "text-slate-600" : ""}`}>
              <p className="flex flex-wrap items-center gap-2 text-sm">
                {!n.dibaca && <Lencana warna="biru">baru</Lencana>}
                <span className={n.dibaca ? "" : "font-medium"}>{n.judul}</span>
              </p>
              <p className="text-sm">{n.isi}</p>
              <p className="text-xs text-slate-500">{n.dibuatPada.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</p>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
