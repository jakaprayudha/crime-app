/** Unduh laporan sebagai Excel bertanda air nama pengunduh. */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { batasBulan, laporanBulanan } from "@/lib/dasbor";
import { laporanAhli, laporanWassidik, PERAN_LAPORAN } from "@/lib/laporan/layanan";
import { laporanKepatuhan } from "@/lib/hak/layanan";
import { buatXlsx } from "@/lib/ekspor/xlsx";
import { teksTandaAir } from "@/lib/berkas/pdf";
import { PERAN_DASBOR } from "@/lib/peran";

export async function GET(req: NextRequest) {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna, q = req.nextUrl.searchParams, jenis = q.get("jenis") ?? "";
  const tanda = teksTandaAir(p);
  let berkas: Buffer, nama: string;
  try {
    if (jenis === "bulanan" && PERAN_DASBOR.includes(p.peran)) {
      const b = q.get("bulan") ?? ""; batasBulan(b);
      const l = await laporanBulanan(p, b);
      berkas = await buatXlsx(`Laporan bulanan ${b}`, tanda, [{ nama: "Per room", kolom: ["Room", "Masuk", "Selesai P-21", "SP3", "RJ", "Tunggakan", "Rata-rata (hari)"], baris: [...l.baris, l.total].map((x) => [x.nama, x.masuk, x.selesaiP21, x.selesaiSp3, x.selesaiRj, x.tunggakan, x.rataHari]) }]);
      nama = `laporan-bulanan-${b}`;
    } else if (jenis === "kepatuhan" && PERAN_LAPORAN.includes(p.peran)) {
      const b = batasBulan(q.get("bulan") ?? "");
      const l = await laporanKepatuhan(p, b.awal, b.akhir);
      berkas = await buatXlsx(`Kepatuhan hak ${q.get("bulan")}`, tanda, [{ nama: "Ringkasan", kolom: ["Room", "Pemeriksaan", "Tanpa advokat", "Tanpa rekaman", "Pendamping kurang", "Keluarga"], baris: l.ringkasan.map((r) => [r.room, r.pemeriksaan, r.tanpaAdvokat, r.tanpaRekaman, r.pendampingKurang, r.keluarga]) }]);
      nama = `kepatuhan-hak-${q.get("bulan")}`;
    } else if (jenis === "wassidik" && PERAN_LAPORAN.includes(p.peran)) {
      const b = batasBulan(q.get("bulan") ?? "");
      const l = await laporanWassidik(p, b.awal, b.akhir);
      berkas = await buatXlsx(`Kepatuhan Wassidik ${q.get("bulan")}`, tanda, [
        { nama: "Ringkasan", kolom: ["Room", "Tenggat RTLS", "Batas tahanan", "Tanpa rekaman", "P-19 berulang"], baris: l.ringkasan.map((r) => [r.room, r.tenggatRtls, r.batasTahanan, r.tanpaRekaman, r.p19Berulang]) },
        { nama: "Rincian", kolom: ["Jenis", "Room", "Perkara", "Uraian"], baris: l.rincian.map((r) => [r.jenis, r.room, r.nomorLp, r.uraian]) },
      ]);
      nama = `wassidik-${q.get("bulan")}`;
    } else if (jenis === "ahli" && PERAN_LAPORAN.includes(p.peran)) {
      const l = await laporanAhli(p, batasBulan(q.get("dari") ?? "").awal, batasBulan(q.get("sampai") ?? "").akhir);
      const kolom = ["Nama", "Permintaan", "BAP selesai", "Rata-rata respons (hari)", "Rata-rata sampai BAP (hari)", "Lewat tenggat"];
      const b = (r: (typeof l.perBidang)[number]) => [r.nama, r.permintaan, r.selesai, r.rataRespons, r.rataSelesai, r.lewatTenggat];
      berkas = await buatXlsx("Kinerja Ahli", tanda, [{ nama: "Per bidang", kolom, baris: l.perBidang.map(b) }, { nama: "Per instansi", kolom, baris: l.perInstansi.map(b) }]);
      nama = "kinerja-ahli";
    } else return new NextResponse("Tidak ditemukan", { status: 404 });
  } catch {
    return new NextResponse("Parameter tidak valid", { status: 400 });
  }
  await catatAudit({ aksi: "EKSPOR_LAPORAN_XLSX", penggunaId: p.id, detail: { jenis } });
  return new NextResponse(new Uint8Array(berkas), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nama}.xlsx"`, "Cache-Control": "private, no-store" } });
}
