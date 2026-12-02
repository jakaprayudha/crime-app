/** Surat pemberitahuan SP3/RJ (draf dari templat). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { wherePerkara } from "@/lib/akses";
import { suratPemberitahuan } from "@/lib/penutupan/layanan";
import { responsPdf } from "@/lib/berkas/unduh";
import { sha256 } from "@/lib/penyimpanan";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const ada = await db.pemberitahuanPenutupan.findFirst({ where: { id: bid, penutupan: { perkaraId: id, perkara: await wherePerkara(sesi.pengguna) } } });
  if (!ada || sesi.pengguna.peran === "MINDIK") return new NextResponse("Tidak ditemukan", { status: 404 });
  const s = await suratPemberitahuan(bid);
  await catatAudit({ aksi: "UNDUH_SURAT_PEMBERITAHUAN", penggunaId: sesi.pengguna.id, objekJenis: "Perkara", objekId: id, detail: { pemberitahuanId: bid } });
  return responsPdf(s.isi, `pemberitahuan-${ada.penerima.toLowerCase()}.pdf`, sha256(s.isi));
}
