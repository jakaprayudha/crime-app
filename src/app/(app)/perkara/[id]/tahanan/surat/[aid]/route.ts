/** TH-03: unduh surat permintaan perpanjangan penahanan (draf dari templat). */
import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { hakTahanan } from "@/lib/tahanan/layanan";
import { suratPermintaanPerpanjangan } from "@/lib/tahanan/surat";
import { namaAman, responsPdf } from "@/lib/berkas/unduh";
import { sha256 } from "@/lib/penyimpanan";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  const p = sesi.pengguna;
  const h = await hakTahanan(p, id);
  const a = h.perkara ? await db.pengajuanPerpanjangan.findFirst({ where: { id: aid, tahanan: { perkaraId: id } } }) : null;
  if (!a) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { aksi: "unduh surat perpanjangan" } });
    return new NextResponse("Tidak ditemukan", { status: 404 });
  }
  const s = await suratPermintaanPerpanjangan(aid);
  const hash = sha256(s.isi);
  await catatAudit({ aksi: "UNDUH_SURAT_PERPANJANGAN", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { pengajuanId: aid, sha256: hash } });
  return responsPdf(s.isi, `permintaan-perpanjangan-${namaAman(s.nomor)}.pdf`, hash);
}
