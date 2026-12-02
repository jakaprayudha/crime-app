/** Menyajikan isi satu versi dokumen (lihat/unduh) dengan pemeriksaan hak, integritas hash, dan jejak audit. */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { bacaVersi } from "@/lib/dokumen/layanan";
import { GalatIntegritas } from "@/lib/penyimpanan";
import { db } from "@/lib/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ versiId: string }> }) {
  const { versiId } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const unduh = req.nextUrl.searchParams.get("unduh") === "1";
  try {
    const r = await bacaVersi(sesi.pengguna, versiId);
    if (!r) return new NextResponse("Tidak ditemukan", { status: 404 });
    await catatAudit({ aksi: unduh ? "UNDUH_DOKUMEN" : "LIHAT_DOKUMEN", penggunaId: sesi.pengguna.id, objekJenis: "Dokumen", objekId: r.versi.dokumenId, detail: { versi: r.versi.versi, sha256: r.versi.sha256 } });
    const aman = encodeURIComponent(r.versi.namaFile);
    return new NextResponse(new Uint8Array(r.isi), {
      headers: {
        "Content-Type": r.versi.mime,
        "Content-Length": String(r.isi.length),
        "Content-Disposition": `${unduh ? "attachment" : "inline"}; filename*=UTF-8''${aman}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
        "X-Sha256": r.versi.sha256,
      },
    });
  } catch (e) {
    if (e instanceof GalatIntegritas) {
      const v = await db.dokumenVersi.findUnique({ where: { id: versiId } });
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: sesi.pengguna.id, objekJenis: "Dokumen", objekId: v?.dokumenId, detail: { versiId, galat: e.message } });
      return new NextResponse(`Integritas dokumen gagal diverifikasi: ${e.message}. Kejadian ini telah dicatat.`, { status: 409 });
    }
    throw e;
  }
}
