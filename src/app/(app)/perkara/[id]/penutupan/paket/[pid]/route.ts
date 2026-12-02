/** Paket jawaban praperadilan (PDF bertanda air nama pengunduh). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { GalatIntegritas, sha256 } from "@/lib/penyimpanan";
import { GalatPraperadilan, paketJawaban } from "@/lib/praperadilan/layanan";
import { tandaAir, teksTandaAir } from "@/lib/berkas/pdf";
import { namaAman, responsPdf } from "@/lib/berkas/unduh";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { pid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  if (!["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"].includes(sesi.pengguna.peran)) return new NextResponse("Tidak ditemukan", { status: 404 });
  try {
    const r = await paketJawaban(sesi.pengguna, pid);
    const isi = await tandaAir(r.isi, teksTandaAir(sesi.pengguna));
    return responsPdf(isi, `paket-praperadilan-${namaAman(r.nomor)}.pdf`, sha256(isi));
  } catch (e) {
    if (e instanceof GalatPraperadilan) return new NextResponse("Tidak ditemukan", { status: 404 });
    if (e instanceof GalatIntegritas) return new NextResponse(`Integritas dokumen gagal: ${e.message}`, { status: 409 });
    throw e;
  }
}
