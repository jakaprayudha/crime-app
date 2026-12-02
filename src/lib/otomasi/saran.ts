/**
 * R-01: saran tindakan RTLS dari unsur yang belum didukung bukti, kontradiksi kronologis tanpa tindakan, dan entri tanpa sumber.
 * R-06: tindakan RTLS massal dari notulen gelar perkara.
 * Semua hasil berlabel "[Saran sistem]" / bersumber gelar dan tetap melalui persetujuan atasan (R-02).
 */
import { z } from "zod";
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, konfigurasiUntukRoom } from "../akses";
import { hitungMatriks } from "../berkas/matriks";
import { saranBidang } from "../ahli/layanan";
import { buatTindakan, GalatRtls, hariWib, isoTanggal, sisaHari, tambahHari, tanggalWib } from "../rtls/layanan";

export type Saran = { kode: string; tindakan: string; sumber: "MATRIKS_UNSUR" | "KONTRADIKSI_KRONOLOGIS" | "LAINNYA"; unsurIds: string[]; alasan: string };

export async function saranRtls(perkaraId: string): Promise<Saran[]> {
  const [m, tindakan, kontradiksi, entri, bidang] = await Promise.all([
    hitungMatriks(perkaraId),
    db.tindakanRtls.findMany({ where: { perkaraId, status: { not: "SELESAI" }, persetujuan: { not: "DITOLAK" } }, include: { unsur: true } }),
    db.kontradiksi.findMany({ where: { perkaraId, status: "TERBUKA", tindakanRtlsId: null } }),
    db.entriKronologis.findMany({ where: { perkaraId, jalur: "PERISTIWA", keyakinan: "BELUM_DIDUKUNG" }, orderBy: { waktuMulai: "asc" } }),
    saranBidang(perkaraId),
  ]);
  const ditangani = new Set(tindakan.flatMap((t) => t.unsur.map((u) => u.unsurId)));
  const hasil: Saran[] = [];
  for (const ps of m.pasal) for (const u of ps.unsur) {
    if (u.jumlah >= 2 || ditangani.has(u.id)) continue;
    const usul = !u.jenis.includes("KETERANGAN_SAKSI") ? "Periksa saksi yang mengetahui langsung"
      : !u.jenis.includes("KETERANGAN_AHLI") && bidang.length ? `Minta keterangan Ahli ${bidang[0].nama}`
      : "Cari alat bukti tambahan (surat / bukti elektronik / barang bukti)";
    hasil.push({ kode: `unsur:${u.id}`, tindakan: `[Saran sistem] ${usul} untuk membuktikan unsur "${u.teks}" (${ps.label})`, sumber: "MATRIKS_UNSUR", unsurIds: [u.id], alasan: `Unsur baru didukung ${u.jumlah} dari 2 alat bukti` });
  }
  for (const k of kontradiksi) hasil.push({ kode: `kontra:${k.id}`, tindakan: `[Saran sistem] Klarifikasi perbedaan ${k.jenis === "WAKTU" ? "waktu" : "tempat"}: ${k.detail}`, sumber: "KONTRADIKSI_KRONOLOGIS", unsurIds: [], alasan: "Kontradiksi kronologis terbuka tanpa tindakan" });
  for (const e of entri) hasil.push({ kode: `entri:${e.id}`, tindakan: `[Saran sistem] Cari dan tautkan sumber (BAP/dokumen) untuk peristiwa: ${e.perbuatan.slice(0, 120)}`, sumber: "LAINNYA", unsurIds: [], alasan: "Entri kronologis belum didukung bukti (K-01)" });
  return hasil;
}

export async function ajukanSaran(p: Pengguna, perkaraId: string, kode: string, pjId?: string, tenggat?: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { unit: true } });
  if (!(await bolehUbahPerkara(p, perkara))) throw new GalatRtls("Anda tidak berwenang mengubah RTLS perkara ini");
  const s = (await saranRtls(perkaraId)).find((x) => x.kode === kode);
  if (!s) throw new GalatRtls("Saran sudah tidak berlaku — muat ulang halaman");
  const konfig = perkara.unit ? await konfigurasiUntukRoom(perkara.unit) : null;
  let t = tenggat ? tanggalWib(tenggat) : tambahHari(new Date(), konfig?.konfig.tenggatRtlsHari ?? 14);
  if (!tenggat && perkara.targetP21 && t > perkara.targetP21) t = perkara.targetP21;
  const r = await buatTindakan(p, perkaraId, { tindakan: s.tindakan, sumber: s.sumber, unsurIds: s.unsurIds, pjId: pjId || p.id, tenggat: isoTanggal(t) });
  if (kode.startsWith("kontra:")) await db.kontradiksi.update({ where: { id: kode.slice(7) }, data: { tindakanRtlsId: r.id } });
  await catatAudit({ aksi: "SARAN_RTLS_DIAJUKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { kode, tindakanId: r.id } });
  return r;
}

const skemaMassal = z.object({
  dokumenId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().optional()),
  butir: z.array(z.object({ teks: z.string().trim().min(10, "Setiap arahan minimal 10 karakter"), pjId: z.string().min(1, "Pilih PJ setiap arahan"), tenggat: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tenggat setiap arahan wajib diisi") })).min(1, "Pilih minimal satu arahan"),
});

/** R-06: semua butir divalidasi lebih dulu (PJ, tenggat ≤ goal) agar tidak ada yang tercipta sebagian. */
export async function rtlsDariGelar(p: Pengguna, perkaraId: string, input: unknown) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  if (!(await bolehUbahPerkara(p, perkara))) throw new GalatRtls("Anda tidak berwenang mengubah RTLS perkara ini");
  const r = skemaMassal.safeParse(input);
  if (!r.success) throw new GalatRtls(r.error.issues[0].message);
  const { butir, dokumenId } = r.data;
  const notulen = dokumenId ? await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId, status: "AKTIF", jenisKode: "NOTULEN_GELAR" } }) : null;
  if (dokumenId && !notulen) throw new GalatRtls("Notulen harus dokumen 'Notulen / hasil gelar perkara' di berkas ini");
  const pjSah = new Set((await db.pengguna.findMany({ where: { roomId: perkara.unitId ?? "-", aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } } })).map((u) => u.id));
  butir.forEach((b, i) => {
    if (!pjSah.has(b.pjId)) throw new GalatRtls(`Arahan ${i + 1}: PJ harus penyidik/Kanit unit pemilik perkara`);
    const t = tanggalWib(b.tenggat);
    if (sisaHari(t) < 0) throw new GalatRtls(`Arahan ${i + 1}: tenggat di masa lalu`);
    if (perkara.targetP21 && hariWib(t) > hariWib(perkara.targetP21)) throw new GalatRtls(`Arahan ${i + 1}: tenggat melewati goal perkara`);
  });
  const dibuat = [];
  for (const b of butir) dibuat.push(await buatTindakan(p, perkaraId, { tindakan: `${b.teks}${notulen ? ` (arahan gelar: ${notulen.judul})` : " (arahan gelar perkara)"}`, sumber: "GELAR", unsurIds: [], pjId: b.pjId, tenggat: b.tenggat }));
  await catatAudit({ aksi: "RTLS_MASSAL_DARI_GELAR", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { jumlah: dibuat.length, dokumenId: dokumenId ?? null, nomor: dibuat.map((t) => t.nomor) } });
  return dibuat;
}
