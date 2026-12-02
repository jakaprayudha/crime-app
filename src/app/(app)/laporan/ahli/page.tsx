import { bukaHalaman } from "@/lib/sesi";
import { batasBulan, bulanIni } from "@/lib/dasbor";
import { laporanAhli, PERAN_LAPORAN } from "@/lib/laporan/layanan";
import { Tabel } from "@/components/Ui";

/** Laporan kinerja Ahli: waktu respons per bidang & per instansi. */
export default async function LaporanAhli({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string }> }) {
  const p = await bukaHalaman("/laporan/ahli", PERAN_LAPORAN);
  const q = await searchParams;
  const dari = q.dari ?? `${bulanIni().slice(0, 4)}-01`, sampai = q.sampai ?? bulanIni();
  let awal: Date, akhir: Date;
  try { awal = batasBulan(dari).awal; akhir = batasBulan(sampai).akhir; } catch { awal = batasBulan(bulanIni()).awal; akhir = batasBulan(bulanIni()).akhir; }
  const l = await laporanAhli(p, awal, akhir);
  const baris = (r: (typeof l.perBidang)[number]) => <tr key={r.nama}><td className="px-4 py-2">{r.nama}</td><td className="px-4 py-2">{r.permintaan}</td><td className="px-4 py-2">{r.selesai}</td><td className="px-4 py-2">{r.rataRespons ?? "—"}</td><td className="px-4 py-2">{r.rataSelesai ?? "—"}</td><td className="px-4 py-2">{r.lewatTenggat}</td></tr>;
  const kepala = ["", "Permintaan", "BAP selesai", "Rata-rata respons (hari)", "Rata-rata sampai BAP (hari)", "Lewat tenggat"];
  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Kinerja Ahli</h1>
        <div className="flex gap-2 text-sm"><form className="flex gap-2"><input type="month" name="dari" defaultValue={dari} className="rounded-md border border-slate-300 px-2 py-1.5" /><input type="month" name="sampai" defaultValue={sampai} className="rounded-md border border-slate-300 px-2 py-1.5" /><button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Tampilkan</button></form>
          <a className="rounded-md border border-slate-300 px-3 py-1.5" href={`/laporan/unduh?jenis=ahli&dari=${dari}&sampai=${sampai}`}>Unduh Excel</a></div>
      </div>
      <h2 className="font-medium">Per bidang</h2>
      <Tabel kepala={["Bidang", ...kepala.slice(1)]}>{l.perBidang.map(baris)}</Tabel>
      <h2 className="font-medium">Per instansi</h2>
      <Tabel kepala={["Instansi", ...kepala.slice(1)]}>{l.perInstansi.map(baris)}</Tabel>
    </div>
  );
}
