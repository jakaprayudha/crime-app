/**
 * Mode luring (fase 14): draf kronologis & BAP yang dibuat di lapangan tanpa koneksi disinkronkan saat online.
 * - Idempoten: setiap draf membawa kunci unik; kirim ulang tidak menggandakan data.
 * - Deteksi konflik: perkara tidak lagi dapat diubah (dilimpahkan/ditutup), entri kemungkinan duplikat
 *   (waktu ±30 menit & uraian mirip), BAP dengan isi identik. Konflik dikembalikan ke pengguna untuk diputuskan.
 */
import { z } from "zod";
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { simpanEntri, GalatKronologis, unsurPerkara } from "../kronologis/layanan";
import { GalatDokumen, unggahDokumen } from "../dokumen/layanan";
import { sha256 } from "../penyimpanan";
import { namaTampil } from "../perkara/tampil";
import { jaccard } from "../otomasi/teks";

export type HasilSinkron = { kunci: string; status: "DITERIMA" | "SUDAH" | "KONFLIK" | "DITOLAK"; objekId?: string; alasan?: string; peringatan?: string };

const skema = z.object({
  kunci: z.string().regex(/^[A-Za-z0-9-]{16,64}$/, "Kunci draf tidak valid"),
  jenis: z.enum(["KRONOLOGIS", "BAP"]),
  perkaraId: z.string().min(1),
  dasar: z.string().datetime({ offset: true }).or(z.string().datetime()),
  paksa: z.boolean().default(false),
  entri: z.record(z.unknown()).optional(),
  bap: z.object({ jenisKode: z.enum(["BAP_SAKSI", "BAP_TERSANGKA", "BAP_AHLI"]), judul: z.string(), pihakId: z.string().optional(), tanggalDokumen: z.string().optional() }).optional(),
});

/** Data minimum untuk bekerja luring: perkara yang dapat diubah pengguna, pihak (nama disamarkan bila rentan), unsur. */
export async function dataLuring(p: Pengguna) {
  const daftar = await db.perkara.findMany({ where: { AND: [await wherePerkara(p), { status: { in: ["PENYIDIKAN", "P19", "BERKAS_DIKIRIM"] } }] }, include: { pihak: { orderBy: { urutan: "asc" } } }, orderBy: { dibuatPada: "desc" }, take: 100 });
  const hasil = [];
  for (const x of daftar) {
    if (!(await bolehUbahPerkara(p, x))) continue;
    hasil.push({
      id: x.id, nomorLp: x.nomorLp, judul: x.judul,
      pihak: x.pihak.map((y) => ({ id: y.id, nama: namaTampil(y, x.tempusMulai), peran: y.peran })),
      unsur: (await unsurPerkara(x.id)).map((g) => ({ label: g.label, unsur: g.unsur.map((u) => ({ id: u.id, teks: u.teks })) })),
    });
  }
  await catatAudit({ aksi: "LURING_DATA_DIUNDUH", penggunaId: p.id, detail: { perkara: hasil.length } });
  return { diunduhPada: new Date().toISOString(), perkara: hasil };
}

export async function terimaDraf(p: Pengguna, input: unknown, berkas?: { nama: string; isi: Buffer } | null): Promise<HasilSinkron> {
  const r = skema.safeParse(input);
  if (!r.success) return { kunci: String((input as { kunci?: string })?.kunci ?? ""), status: "DITOLAK", alasan: r.error.issues[0].message };
  const d = r.data;
  const sudah = await db.drafLuringDiterima.findUnique({ where: { kunci: d.kunci } });
  if (sudah) return { kunci: d.kunci, status: "SUDAH", objekId: sudah.objekId };
  const perkara = await db.perkara.findUnique({ where: { id: d.perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara)) || ["P21", "SP3", "SELESAI_RJ"].includes(perkara.status))
    return { kunci: d.kunci, status: "KONFLIK", alasan: "Perkara tidak lagi dapat Anda ubah (dilimpahkan, ditutup, atau di luar cakupan). Serahkan draf kepada penyidik pemilik." };
  const peringatan = perkara.diubahPada > new Date(d.dasar) ? "Data perkara berubah sejak diunduh untuk luring — periksa kembali hasilnya." : undefined;
  let objekId: string;
  try {
    if (d.jenis === "KRONOLOGIS") {
      const e = d.entri as { waktuMulai?: string; perbuatan?: string; jalur?: string } | undefined;
      if (!e) return { kunci: d.kunci, status: "DITOLAK", alasan: "Isi entri kosong" };
      if (!d.paksa && e.waktuMulai && e.perbuatan) {
        const w = new Date(e.waktuMulai.length === 16 ? e.waktuMulai + ":00+07:00" : e.waktuMulai);
        const mirip = await db.entriKronologis.findMany({ where: { perkaraId: perkara.id, jalur: e.jalur === "PENANGANAN" ? "PENANGANAN" : "PERISTIWA", waktuMulai: { gte: new Date(+w - 30 * 60_000), lte: new Date(+w + 30 * 60_000) } } });
        const dup = mirip.find((m) => jaccard(m.perbuatan, e.perbuatan!) >= 0.6);
        if (dup) return { kunci: d.kunci, status: "KONFLIK", alasan: `Kemungkinan duplikat dengan entri yang sudah ada: "${dup.perbuatan.slice(0, 80)}"`, objekId: dup.id };
      }
      objekId = (await simpanEntri(p, perkara.id, d.entri)).entriId;
    } else {
      if (!d.bap || !berkas?.isi.length) return { kunci: d.kunci, status: "DITOLAK", alasan: "File BAP tidak ikut terkirim" };
      if (!d.paksa) {
        const ada = await db.dokumenVersi.findFirst({ where: { sha256: sha256(berkas.isi), dokumen: { perkaraId: perkara.id, status: "AKTIF" } } });
        if (ada) return { kunci: d.kunci, status: "KONFLIK", alasan: "BAP dengan isi identik sudah ada di berkas", objekId: ada.dokumenId };
      }
      objekId = (await unggahDokumen(p, perkara.id, { ...d.bap, pihakId: d.bap.pihakId ?? "" }, berkas)).dokumenId;
    }
  } catch (e) {
    if (e instanceof GalatKronologis || e instanceof GalatDokumen) return { kunci: d.kunci, status: "DITOLAK", alasan: e.message };
    throw e;
  }
  await db.drafLuringDiterima.create({ data: { kunci: d.kunci, penggunaId: p.id, jenis: d.jenis, objekId } });
  await catatAudit({ aksi: "LURING_DISINKRONKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: perkara.id, detail: { kunci: d.kunci, jenis: d.jenis, objekId, dipaksa: d.paksa, peringatan: peringatan ?? null } });
  return { kunci: d.kunci, status: "DITERIMA", objekId, peringatan };
}
