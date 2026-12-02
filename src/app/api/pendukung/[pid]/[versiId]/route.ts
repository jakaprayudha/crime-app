/** RM-04: dokumen untuk room pendukung — hanya bagian yang diizinkan; integritas & audit. */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { bacaBerkas, GalatIntegritas } from "@/lib/penyimpanan";
import { aksesPendukung, BAGIAN_PENDUKUNG } from "@/lib/lintas/pendukung";

export async function GET(_: Request, { params }: { params: Promise<{ pid: string; versiId: string }> }) {
  const { pid, versiId } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  if (!(await aksesPendukung(sesi.pengguna, pid))) return new NextResponse("Tidak ditemukan", { status: 404 });
  const v = await db.dokumenVersi.findFirst({ where: { id: versiId, dokumen: { perkaraId: pid, status: "AKTIF", jenis: { bagian: { in: BAGIAN_PENDUKUNG } } } } });
  if (!v) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const isi = await bacaBerkas(v.kunciPenyimpanan, v.sha256);
    await catatAudit({ aksi: "LIHAT_DOKUMEN_PENDUKUNG", penggunaId: sesi.pengguna.id, objekJenis: "Dokumen", objekId: v.dokumenId, detail: { perkaraId: pid } });
    return new NextResponse(new Uint8Array(isi), { headers: { "Content-Type": v.mime, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(v.namaFile)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox", "Cache-Control": "private, no-store", "X-Sha256": v.sha256 } });
  } catch (e) {
    if (e instanceof GalatIntegritas) return new NextResponse("Integritas dokumen gagal diverifikasi", { status: 409 });
    throw e;
  }
}
