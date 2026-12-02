/** Ekspor laporan bulanan per room (CSV). */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { PERAN_DASBOR } from "@/lib/peran";
import { batasBulan, laporanBulanan, laporanCsv } from "@/lib/dasbor";

export async function GET(req: NextRequest) {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna;
  if (!PERAN_DASBOR.includes(p.peran)) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, detail: { aksi: "ekspor laporan bulanan" } });
    return new NextResponse("Tidak ditemukan", { status: 404 });
  }
  const bulan = req.nextUrl.searchParams.get("bulan") ?? "";
  try { batasBulan(bulan); } catch { return new NextResponse("Bulan tidak valid (format YYYY-MM)", { status: 400 }); }
  const isi = laporanCsv(await laporanBulanan(p, bulan));
  await catatAudit({ aksi: "EKSPOR_LAPORAN_BULANAN", penggunaId: p.id, detail: { bulan } });
  return new NextResponse(isi, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-bulanan-${bulan}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
