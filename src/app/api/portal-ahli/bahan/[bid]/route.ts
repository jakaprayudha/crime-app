/** A-04: Ahli mengunduh bahan yang dikirim kepadanya (hash diperiksa, akses dicatat). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { GalatIntegritas } from "@/lib/penyimpanan";
import { bahanUntukAhli, GalatAhli } from "@/lib/ahli/layanan";
import { catatAudit } from "@/lib/audit";

export async function GET(_: Request, { params }: { params: Promise<{ bid: string }> }) {
  const { bid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  try {
    const b = await bahanUntukAhli(sesi.pengguna, bid);
    if (!b) return new NextResponse("Tidak ditemukan", { status: 404 });
    return new NextResponse(new Uint8Array(b.isi), {
      headers: { "Content-Type": b.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(b.nama)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store", "X-Sha256": b.sha256 },
    });
  } catch (e) {
    if (e instanceof GalatIntegritas || e instanceof GalatAhli) {
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: sesi.pengguna.id, detail: { bahanId: bid, galat: e.message } });
      return new NextResponse("Integritas bahan gagal diverifikasi — bahan tidak disajikan. Kejadian ini telah dicatat.", { status: 409 });
    }
    throw e;
  }
}
