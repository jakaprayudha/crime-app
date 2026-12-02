/** Foto barang bukti (hak akses + integritas hash). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";
import { bacaBerkas, GalatIntegritas } from "@/lib/penyimpanan";
import { hakBb } from "@/lib/barang-bukti/layanan";
import { catatAudit } from "@/lib/audit";

export async function GET(_: Request, { params }: { params: Promise<{ fid: string }> }) {
  const { fid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const f = await db.fotoBarangBukti.findUnique({ where: { id: fid }, include: { barangBukti: true } });
  if (!f || !(await hakBb(sesi.pengguna, f.barangBukti.perkaraId)).perkara) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const isi = await bacaBerkas(f.kunciPenyimpanan, f.sha256);
    return new NextResponse(new Uint8Array(isi), { headers: { "Content-Type": f.mime, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof GalatIntegritas) {
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: sesi.pengguna.id, objekJenis: "BarangBukti", objekId: f.barangBuktiId, detail: { fotoId: fid, galat: e.message } });
      return new NextResponse("Integritas foto gagal diverifikasi", { status: 409 });
    }
    throw e;
  }
}
