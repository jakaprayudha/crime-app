import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { cakupan, jalurRoom, teksJalur } from "@/lib/akses";
import { batasBulan, bulanIni, laporanBulanan } from "@/lib/dasbor";
import { PERAN_DASBOR } from "@/lib/peran";
import { Peringatan, Tabel } from "@/components/Ui";

export default async function LaporanBulanan({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  const p = await bukaHalaman("/dasbor/laporan", PERAN_DASBOR);
  const q = await searchParams;
  let bulan = q.bulan ?? bulanIni();
  try { batasBulan(bulan); } catch { bulan = bulanIni(); }
  const [l, c] = await Promise.all([laporanBulanan(p, bulan), cakupan(p)]);
  await catatAudit({ aksi: "LIHAT_LAPORAN_BULANAN", penggunaId: p.id, detail: { bulan } });
  const lingkup = c.jenis === "SEMUA" ? "Semua room" : c.jenis === "ROOM" ? teksJalur(await jalurRoom(c.akar)) : c.alasan;
  const namaBulan = new Date(`${bulan}-15T00:00:00+07:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/dasbor" className="text-sm underline">← Dasbor</Link>
          <h1 className="mt-1 text-2xl font-semibold">Laporan bulanan — {namaBulan}</h1>
          <p className="text-sm text-slate-600">{lingkup}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <form className="flex gap-2">
            <input type="month" name="bulan" defaultValue={bulan} className="rounded-md border border-slate-300 px-2 py-1.5" />
            <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Tampilkan</button>
          </form>
          <a href={`/dasbor/laporan/csv?bulan=${bulan}`} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100">Unduh CSV</a>
        </div>
      </div>
      <Tabel kepala={["Room", "Masuk", "Selesai P-21", "SP3", "RJ", "Tunggakan akhir bulan", "Rata-rata penyelesaian"]}>
        {[...l.baris, l.total].map((b, i) => (
          <tr key={i} className={b.nama === "Total" ? "bg-slate-50 font-medium" : ""} data-baris={b.nama}>
            <td className="px-4 py-2">{b.nama}</td>
            <td className="px-4 py-2" data-masuk={b.masuk}>{b.masuk}</td>
            <td className="px-4 py-2" data-selesai={b.selesaiP21}>{b.selesaiP21}</td>
            <td className="px-4 py-2">{b.selesaiSp3}</td>
            <td className="px-4 py-2">{b.selesaiRj}</td>
            <td className="px-4 py-2" data-tunggakan={b.tunggakan}>{b.tunggakan}</td>
            <td className="px-4 py-2">{b.rataHari === null ? "—" : `${b.rataHari} hari`}</td>
          </tr>
        ))}
      </Tabel>
      <Peringatan warna="biru">
        Masuk = tanggal LP di bulan ini. Selesai = P-21 tercatat, atau SP3/RJ final, di bulan ini. Tunggakan = perkara yang belum selesai pada akhir bulan.
        Rata-rata penyelesaian = tanggal LP sampai tanggal P-21.
      </Peringatan>
    </div>
  );
}
