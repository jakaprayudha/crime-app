/** Unduh PDF berkas persis seperti saat dikirim ke Penuntut Umum (hash diverifikasi). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { bacaBerkas, GalatIntegritas } from "@/lib/penyimpanan";
import { namaAman, perkaraUntukUnduh, responsPdf } from "@/lib/berkas/unduh";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna;
  const perkara = await perkaraUntukUnduh(p, id, "unduh PDF pengiriman");
  const kirim = perkara ? await db.pengirimanBerkas.findFirst({ where: { id: pid, perkaraId: id } }) : null;
  if (!perkara || !kirim) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const isi = await bacaBerkas(kirim.kunciPenyimpanan, kirim.sha256);
    await catatAudit({ aksi: "UNDUH_PDF_PENGIRIMAN", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { pengirimanId: pid, ke: kirim.ke, sha256: kirim.sha256 } });
    return responsPdf(isi, `berkas-${namaAman(perkara.nomorLp)}-tahap1-ke${kirim.ke}.pdf`, kirim.sha256);
  } catch (e) {
    if (e instanceof GalatIntegritas) {
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { pengirimanId: pid, galat: e.message } });
      return new NextResponse(`Integritas PDF pengiriman gagal diverifikasi: ${e.message}. Kejadian ini telah dicatat.`, { status: 409 });
    }
    throw e;
  }
}
