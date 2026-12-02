/** BB-03: unduh salinan forensik — hash diverifikasi ulang setiap kali dibuka; tidak cocok → 409 & dilaporkan. */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { hakBb, verifikasiHash } from "@/lib/barang-bukti/layanan";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const bb = await db.barangBukti.findUnique({ where: { id } });
  if (!bb || !bb.salinanKunci || !(await hakBb(sesi.pengguna, bb.perkaraId)).perkara) return new NextResponse("Tidak ditemukan", { status: 404 });
  const v = await verifikasiHash(bb, sesi.pengguna.id, "salinan dibuka");
  if (!v.isi) return new NextResponse("Hash salinan forensik tidak cocok — salinan tidak disajikan. Kejadian ini telah dicatat.", { status: 409 });
  await catatAudit({ aksi: "BB_SALINAN_DIUNDUH", penggunaId: sesi.pengguna.id, objekJenis: "BarangBukti", objekId: id, detail: { sha256: bb.salinanSha256 } });
  return new NextResponse(new Uint8Array(v.isi), {
    headers: {
      "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(bb.salinanNama ?? "salinan.bin")}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, no-store", "X-Sha256": bb.salinanSha256!,
    },
  });
}
