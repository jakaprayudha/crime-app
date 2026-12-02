/**
 * B-03 Matriks unsur × alat bukti (fase 6). Setiap unsur pasal yang DITERAPKAN harus didukung minimal
 * dua alat bukti (dua dokumen aktif berbeda) sebelum berkas bisa dikirim (US-07).
 */
import { z } from "zod";
import type { JenisAlatBukti, Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";

export class GalatBerkas extends Error {}

export const MIN_ALAT_BUKTI = 2;

export const LABEL_ALAT_BUKTI: Record<JenisAlatBukti, string> = {
  KETERANGAN_SAKSI: "Keterangan saksi",
  KETERANGAN_AHLI: "Keterangan ahli",
  SURAT: "Surat",
  KETERANGAN_TERSANGKA: "Keterangan tersangka",
  BUKTI_ELEKTRONIK: "Bukti elektronik",
  BARANG_BUKTI: "Barang bukti",
};

export type WarnaStatus = "merah" | "kuning" | "hijau";

/** Unsur dari versi pasal yang diterapkan (bukan pembanding peralihan). */
export async function unsurDiterapkan(perkaraId: string) {
  const pasal = await db.perkaraPasal.findMany({
    where: { perkaraId }, orderBy: { urutan: "asc" },
    include: { pasalVersi: { include: { pasal: { include: { uu: true } }, unsur: { orderBy: { urutan: "asc" } } } } },
  });
  return pasal.map((x) => ({
    label: `Pasal ${x.pasalVersi.pasal.nomor} ${x.pasalVersi.pasal.uu.singkatan}${x.juncto ? ` ${x.juncto}` : ""}`,
    judul: x.pasalVersi.judul,
    unsur: x.pasalVersi.unsur,
  }));
}

export async function hitungMatriks(perkaraId: string) {
  const [grup, bukti, entriUnsur] = await Promise.all([
    unsurDiterapkan(perkaraId),
    db.buktiUnsur.findMany({ where: { perkaraId }, include: { dokumen: { include: { jenis: true } } }, orderBy: { dibuatPada: "asc" } }),
    db.entriUnsur.findMany({ where: { entri: { perkaraId } }, include: { entri: { include: { sumber: { include: { dokumen: true } } } } } }),
  ]);
  const pasal = grup.map((g) => ({
    ...g,
    unsur: g.unsur.map((u) => {
      const milik = bukti.filter((b) => b.unsurId === u.id);
      const aktif = milik.filter((b) => b.dokumen.status === "AKTIF");
      const jumlah = new Set(aktif.map((b) => b.dokumenId)).size;
      const jenis = new Set(aktif.map((b) => b.jenis));
      const status: WarnaStatus = jumlah < MIN_ALAT_BUKTI ? "merah" : jenis.size < 2 ? "kuning" : "hijau";
      // Saran: dokumen sumber kronologis yang tertaut unsur ini tetapi belum ada di matriks
      const sudah = new Set(milik.map((b) => b.dokumenId));
      const saran = new Map<string, { id: string; judul: string }>();
      for (const eu of entriUnsur.filter((x) => x.unsurId === u.id))
        for (const s of eu.entri.sumber) if (s.dokumen.status === "AKTIF" && !sudah.has(s.dokumenId)) saran.set(s.dokumenId, { id: s.dokumenId, judul: s.dokumen.judul });
      return { ...u, bukti: milik, jumlah, jenis: [...jenis], status, saran: [...saran.values()] };
    }),
  }));
  const semua = pasal.flatMap((p) => p.unsur);
  const terbukti = semua.filter((u) => u.jumlah >= MIN_ALAT_BUKTI).length;
  return { pasal, total: semua.length, terbukti, lengkap: semua.length > 0 && terbukti === semua.length };
}

export type Matriks = Awaited<ReturnType<typeof hitungMatriks>>;

const opsional = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).trim()), z.string().max(300).optional());
const skemaTaut = z.object({
  unsurId: z.string().min(1, "Pilih unsur"),
  dokumenId: z.string().min(1, "Pilih dokumen alat bukti"),
  jenis: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(Object.keys(LABEL_ALAT_BUKTI) as [JenisAlatBukti, ...JenisAlatBukti[]]).optional()),
  halaman: opsional,
  keterangan: opsional,
});

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatBerkas("Anda tidak berwenang mengubah berkas perkara ini");
  }
  return perkara;
}

export async function tautkanBukti(p: Pengguna, perkaraId: string, input: unknown) {
  await wajibUbah(p, perkaraId, "tautkan alat bukti");
  const r = skemaTaut.safeParse(input);
  if (!r.success) throw new GalatBerkas(r.error.issues[0].message);
  const m = r.data;
  const sah = new Set((await unsurDiterapkan(perkaraId)).flatMap((g) => g.unsur.map((u) => u.id)));
  if (!sah.has(m.unsurId)) throw new GalatBerkas("Unsur harus berasal dari pasal yang diterapkan");
  const dok = await db.dokumen.findFirst({ where: { id: m.dokumenId, perkaraId, status: "AKTIF" }, include: { jenis: true } });
  if (!dok) throw new GalatBerkas("Alat bukti harus dokumen aktif di berkas perkara ini");
  const jenis = m.jenis ?? dok.jenis.alatBukti;
  if (!jenis) throw new GalatBerkas(`${dok.jenis.nama} bukan alat bukti otomatis — pilih jenis alat buktinya`);
  const data = { jenis, halaman: m.halaman ?? null, keterangan: m.keterangan ?? null };
  const b = await db.buktiUnsur.upsert({
    where: { perkaraId_unsurId_dokumenId: { perkaraId, unsurId: m.unsurId, dokumenId: m.dokumenId } },
    update: data,
    create: { ...data, perkaraId, unsurId: m.unsurId, dokumenId: m.dokumenId, olehId: p.id },
  });
  await catatAudit({ aksi: "MATRIKS_BUKTI_DITAUTKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { unsurId: m.unsurId, dokumenId: m.dokumenId, jenis } });
  return b;
}

export async function lepasBukti(p: Pengguna, buktiId: string) {
  const b = await db.buktiUnsur.findUnique({ where: { id: buktiId } });
  if (!b) throw new GalatBerkas("Tautan tidak ditemukan");
  await wajibUbah(p, b.perkaraId, "lepas alat bukti");
  await db.buktiUnsur.delete({ where: { id: buktiId } });
  await catatAudit({ aksi: "MATRIKS_BUKTI_DILEPAS", penggunaId: p.id, objekJenis: "Perkara", objekId: b.perkaraId, detail: { unsurId: b.unsurId, dokumenId: b.dokumenId } });
}
