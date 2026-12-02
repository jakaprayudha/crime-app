/** K-04: ekspor kronologis — naratif (untuk resume) atau tabel CSV (lampiran berkas). */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { wherePerkara } from "@/lib/akses";
import { punyaHak } from "@/lib/matriks-akses";
import { ekspor } from "@/lib/kronologis/layanan";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna;
  const perkara = punyaHak(p.peran, "KRONOLOGIS", "L") && p.peran !== "AHLI" ? await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } }) : null;
  if (!perkara) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { aksi: "ekspor kronologis" } });
    return new NextResponse("Tidak ditemukan", { status: 404 });
  }
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "naratif";
  const isi = await ekspor(id, format);
  await catatAudit({ aksi: "EKSPOR_KRONOLOGIS", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { format } });
  const nama = `kronologis-${perkara.nomorLp.replace(/[^A-Za-z0-9]+/g, "-")}.${format === "csv" ? "csv" : "txt"}`;
  return new NextResponse(isi, {
    headers: {
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nama}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
