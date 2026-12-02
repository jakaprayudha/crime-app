/** B-07: ekspor seluruh berkas menjadi satu PDF berurutan dengan daftar isi & nomor halaman. */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { GalatIntegritas, sha256 } from "@/lib/penyimpanan";
import { susunPdfBerkas, tandaAir, teksTandaAir } from "@/lib/berkas/pdf";
import { namaAman, perkaraUntukUnduh, responsPdf } from "@/lib/berkas/unduh";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna;
  const perkara = await perkaraUntukUnduh(p, id, "ekspor PDF berkas");
  if (!perkara) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const pdf = await susunPdfBerkas(id, { olehNama: p.nama, label: "Salinan kerja (belum dikirim)" });
    pdf.isi = await tandaAir(pdf.isi, teksTandaAir(p)); // ekspor bertanda air nama pengunduh
    const hash = sha256(pdf.isi);
    await catatAudit({ aksi: "EKSPOR_BERKAS_PDF", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { halaman: pdf.halaman, sha256: hash } });
    return responsPdf(pdf.isi, `berkas-${namaAman(perkara.nomorLp)}.pdf`, hash);
  } catch (e) {
    if (e instanceof GalatIntegritas) {
      await catatAudit({ aksi: "INTEGRITAS_GAGAL", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { aksi: "ekspor PDF berkas", galat: e.message } });
      return new NextResponse(`Integritas dokumen gagal diverifikasi: ${e.message}. Ekspor dibatalkan dan kejadian ini dicatat.`, { status: 409 });
    }
    throw e;
  }
}
