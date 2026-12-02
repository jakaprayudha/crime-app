import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { batasBulan, bulanIni } from "@/lib/dasbor";
import { laporanWassidik, PERAN_LAPORAN } from "@/lib/laporan/layanan";
import { Tabel } from "@/components/Ui";

/** Laporan kepatuhan Wassidik: pelanggaran tenggat, batas tahanan, pemeriksaan tanpa rekaman, P-19 berulang. */
export default async function LaporanWassidik({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  const p = await bukaHalaman("/laporan/wassidik", PERAN_LAPORAN);
  let bulan = (await searchParams).bulan ?? bulanIni();
  try { batasBulan(bulan); } catch { bulan = bulanIni(); }
  const { awal, akhir } = batasBulan(bulan);
  const l = await laporanWassidik(p, awal, akhir);
  return (
    <div className="max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Laporan kepatuhan (Wassidik)</h1>
        <div className="flex gap-2 text-sm"><form className="flex gap-2"><input type="month" name="bulan" defaultValue={bulan} className="rounded-md border border-slate-300 px-2 py-1.5" /><button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Tampilkan</button></form>
          <a className="rounded-md border border-slate-300 px-3 py-1.5" href={`/laporan/unduh?jenis=wassidik&bulan=${bulan}`}>Unduh Excel</a></div>
      </div>
      <Tabel kepala={["Room", "Pelanggaran tenggat RTLS", "Pelanggaran batas tahanan", "Pemeriksaan tanpa rekaman", "Berkas P-19 berulang"]}>
        {l.ringkasan.map((r) => <tr key={r.room} data-room={r.room}><td className="px-4 py-2">{r.room}</td><td className="px-4 py-2">{r.tenggatRtls}</td><td className="px-4 py-2" data-batas-tahanan={r.batasTahanan}>{r.batasTahanan}</td><td className="px-4 py-2">{r.tanpaRekaman}</td><td className="px-4 py-2" data-p19={r.p19Berulang}>{r.p19Berulang}</td></tr>)}
        {!l.ringkasan.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Tidak ada temuan.</td></tr>}
      </Tabel>
      {l.rincian.length > 0 && <Tabel kepala={["Jenis", "Room", "Perkara", "Uraian"]}>{l.rincian.map((r, i) => <tr key={i}><td className="px-4 py-2 text-xs">{r.jenis}</td><td className="px-4 py-2 text-xs">{r.room}</td><td className="px-4 py-2 text-xs"><Link className="underline" href={`/perkara/${r.perkaraId}`}>{r.nomorLp}</Link></td><td className="px-4 py-2 text-xs">{r.uraian}</td></tr>)}</Tabel>}
    </div>
  );
}
