/** HK-03: rekaman pemeriksaan (hak akses perkara + verifikasi hash + audit). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { bacaBerkas, GalatIntegritas } from "@/lib/penyimpanan";
import { hakHak } from "@/lib/hak/layanan";

export async function GET(_: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const s = await db.sesiPemeriksaan.findUnique({ where: { id: sid } });
  if (!s?.rekamanKunci || !(await hakHak(sesi.pengguna, s.perkaraId)).perkara) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const isi = await bacaBerkas(s.rekamanKunci, s.rekamanSha256!);
    await catatAudit({ aksi: "REKAMAN_DIBUKA", penggunaId: sesi.pengguna.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId: sid } });
    return new NextResponse(new Uint8Array(isi), { headers: { "Content-Type": s.rekamanMime ?? "application/octet-stream", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(s.rekamanNama ?? "rekaman")}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; media-src 'self'; sandbox", "Cache-Control": "private, no-store", "X-Sha256": s.rekamanSha256! } });
  } catch (e) {
    if (e instanceof GalatIntegritas) {
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: sesi.pengguna.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId: sid, galat: e.message } });
      return new NextResponse("Integritas rekaman gagal diverifikasi", { status: 409 });
    }
    throw e;
  }
}
