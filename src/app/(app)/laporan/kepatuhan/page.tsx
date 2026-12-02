import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { laporanKepatuhan } from "@/lib/hak/layanan";
import { namaTampil } from "@/lib/perkara/tampil";
import { batasBulan, bulanIni } from "@/lib/dasbor";
import { Lencana, Tabel } from "@/components/Ui";

/** US-08: pemeriksaan tanpa advokat / tanpa rekaman per room dan periode. */
export default async function LaporanKepatuhan({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  const p = await bukaHalaman("/laporan/kepatuhan", ["WASSIDIK", "KASUBDIT", "DIREKTUR"]);
  let bulan = (await searchParams).bulan ?? bulanIni();
  try { batasBulan(bulan); } catch { bulan = bulanIni(); }
  const { awal, akhir } = batasBulan(bulan);
  const l = await laporanKepatuhan(p, awal, akhir);
  return (
    <div className="max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Kepatuhan hak para pihak</h1>
        <div className="flex gap-2 text-sm">
          <form className="flex gap-2"><input type="month" name="bulan" defaultValue={bulan} className="rounded-md border border-slate-300 px-2 py-1.5" /><button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Tampilkan</button></form>
          <a className="rounded-md border border-slate-300 px-3 py-1.5" href={`/laporan/kepatuhan/csv?bulan=${bulan}`}>Unduh CSV</a>
        </div>
      </div>
      <Tabel kepala={["Room", "Pemeriksaan selesai", "Tanpa advokat", "Tanpa rekaman", "Pendamping/juru bahasa kurang", "Pemberitahuan keluarga"]}>
        {l.ringkasan.map((r) => (
          <tr key={r.room} data-room={r.room}>
            <td className="px-4 py-2">{r.room}</td><td className="px-4 py-2">{r.pemeriksaan}</td>
            <td className="px-4 py-2" data-tanpa-advokat={r.tanpaAdvokat}>{r.tanpaAdvokat ? <Lencana warna="merah">{r.tanpaAdvokat}</Lencana> : 0}</td>
            <td className="px-4 py-2" data-tanpa-rekaman={r.tanpaRekaman}>{r.tanpaRekaman ? <Lencana warna="kuning">{r.tanpaRekaman}</Lencana> : 0}</td>
            <td className="px-4 py-2">{r.pendampingKurang}</td><td className="px-4 py-2">{r.keluarga}</td>
          </tr>
        ))}
        {l.ringkasan.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Tidak ada pemeriksaan selesai pada periode ini.</td></tr>}
      </Tabel>
      {l.rincian.length > 0 && (
        <Tabel kepala={["Perkara", "Pihak", "Temuan"]}>
          {l.rincian.map(({ sesi, temuan }) => (
            <tr key={sesi.id}>
              <td className="px-4 py-2"><Link className="underline" href={`/perkara/${sesi.perkaraId}/hak/${sesi.id}`}>{sesi.perkara.nomorLp}</Link> #{sesi.nomor}</td>
              <td className="px-4 py-2">{namaTampil(sesi.pihak, sesi.perkara.tempusMulai)} ({sesi.pihak.peran.toLowerCase()})</td>
              <td className="px-4 py-2 text-xs">{temuan.filter((t) => t.kode !== "HAK").map((t) => t.teks).join("; ")}</td>
            </tr>
          ))}
        </Tabel>
      )}
    </div>
  );
}
