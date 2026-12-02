/**
 * Kronologis perkara (fase 5): satu sumber kebenaran untuk LP, BAP, dan resume.
 * - K-01: entri tanpa sumber = "belum didukung bukti"; keyakinan dihitung dari jumlah dokumen sumber.
 * - K-03: tempus delicti diturunkan dari entri peristiwa yang tertaut unsur pasal → menentukan rezim KUHP.
 * - K-06: entri penanganan dibuat/diperbarui otomatis dari dokumen yang diunggah.
 */
import { z } from "zod";
import type { KeyakinanKronologis, Pengguna, Prisma } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { rezimDariTempus } from "../hukum/tanggal";
import { namaTampil } from "../perkara/tampil";

export class GalatKronologis extends Error {}

// ───────────── Keyakinan (K-01) ─────────────

export async function hitungKeyakinan(entriId: string): Promise<KeyakinanKronologis> {
  const e = await db.entriKronologis.findUniqueOrThrow({ where: { id: entriId }, include: { sumber: { include: { dokumen: true } } } });
  const dokumenAktif = new Set(e.sumber.filter((s) => s.dokumen.status === "AKTIF").map((s) => s.dokumenId));
  const keyakinan: KeyakinanKronologis = e.ditandaiBertentangan ? "BERTENTANGAN" : dokumenAktif.size >= 2 ? "DIKONFIRMASI" : dokumenAktif.size === 1 ? "SATU_SUMBER" : "BELUM_DIDUKUNG";
  if (keyakinan !== e.keyakinan) await db.entriKronologis.update({ where: { id: entriId }, data: { keyakinan } });
  return keyakinan;
}

/** Dokumen berubah status → hitung ulang semua entri yang memakainya sebagai sumber. */
export async function hitungUlangKeyakinanDokumen(dokumenId: string) {
  const s = await db.sumberEntri.findMany({ where: { dokumenId }, select: { entriId: true } });
  for (const id of new Set(s.map((x) => x.entriId))) await hitungKeyakinan(id);
}

// ───────────── Entri penanganan otomatis (K-06) ─────────────

export async function sinkronEntriPenanganan(dokumenId: string, olehId?: string) {
  const dok = await db.dokumen.findUniqueOrThrow({ where: { id: dokumenId }, include: { jenis: true, pihak: true, perkara: true, entriOtomatis: true } });
  const templat = dok.jenis.ringkasanPenanganan;
  const layak = dok.status === "AKTIF" && templat && dok.tanggalDokumen;
  if (!layak) {
    if (dok.entriOtomatis) {
      await db.entriKronologis.delete({ where: { id: dok.entriOtomatis.id } });
      await catatAudit({ aksi: "KRONOLOGIS_OTOMATIS_DIHAPUS", penggunaId: olehId, objekJenis: "Perkara", objekId: dok.perkaraId, detail: { dokumenId, perbuatan: dok.entriOtomatis.perbuatan } });
      await sinkronTempus(dok.perkaraId, olehId);
    }
    return null;
  }
  const perbuatan = templat
    .replaceAll("{nomor}", dok.nomorSurat ?? "(tanpa nomor)")
    .replaceAll("{judul}", dok.judul)
    .replaceAll("{pihak}", dok.pihak ? namaTampil(dok.pihak, dok.perkara.tempusMulai) : dok.judul);
  const data = { jalur: "PENANGANAN" as const, waktuMulai: dok.tanggalDokumen!, perkiraan: dok.sumberTanggal === "OCR", perbuatan, asal: "OTOMATIS" as const };
  const entri = dok.entriOtomatis
    ? await db.entriKronologis.update({ where: { id: dok.entriOtomatis.id }, data })
    : await db.entriKronologis.create({
        data: { ...data, perkaraId: dok.perkaraId, dokumenAsalId: dokumenId, tempat: null, sumber: { create: { dokumenId } }, ...(dok.pihakId ? { pihak: { create: { pihakId: dok.pihakId } } } : {}) },
      });
  if (dok.entriOtomatis) {
    await db.entriPihak.deleteMany({ where: { entriId: entri.id } });
    if (dok.pihakId) await db.entriPihak.create({ data: { entriId: entri.id, pihakId: dok.pihakId } });
  }
  await hitungKeyakinan(entri.id);
  if (!dok.entriOtomatis || dok.entriOtomatis.perbuatan !== perbuatan || +dok.entriOtomatis.waktuMulai !== +data.waktuMulai) {
    await catatAudit({ aksi: dok.entriOtomatis ? "KRONOLOGIS_OTOMATIS_DIPERBARUI" : "KRONOLOGIS_OTOMATIS_DIBUAT", penggunaId: olehId, objekJenis: "Perkara", objekId: dok.perkaraId, detail: { dokumenId, perbuatan, waktu: data.waktuMulai.toISOString() } });
  }
  return entri;
}

// ───────────── Tempus delicti dari kronologis (K-03) ─────────────

export async function sinkronTempus(perkaraId: string, olehId?: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  const entri = await db.entriKronologis.findMany({ where: { perkaraId, jalur: "PERISTIWA", unsur: { some: {} } }, orderBy: { waktuMulai: "asc" } });
  if (!entri.length) {
    if (perkara.tempusDariKronologis) await db.perkara.update({ where: { id: perkaraId }, data: { tempusDariKronologis: false } });
    return { berubah: false, rezimBerubah: false };
  }
  const mulai = entri[0].waktuMulai;
  const akhir = new Date(Math.max(...entri.map((e) => +(e.waktuSelesai ?? e.waktuMulai))));
  const selesai = +akhir === +mulai ? null : akhir;
  const rezim = rezimDariTempus(mulai);
  const berubah = +perkara.tempusMulai !== +mulai || +(perkara.tempusSelesai ?? 0) !== +(selesai ?? 0) || !perkara.tempusDariKronologis;
  if (!berubah) return { berubah: false, rezimBerubah: false };
  const rezimBerubah = rezim !== perkara.rezimKuhp;
  await db.perkara.update({
    where: { id: perkaraId },
    data: {
      tempusMulai: mulai, tempusSelesai: selesai, tempusDariKronologis: true, rezimKuhp: rezim,
      ...(rezimBerubah
        ? { pasalPerluDitinjau: true, catatanTinjau: rezim === "PERALIHAN" ? "Tempus dari kronologis jatuh sebelum 2 Januari 2026: pilih pasal yang diterapkan (lama/baru) dan alasannya." : "Tempus dari kronologis jatuh sejak 2 Januari 2026: pasal KUHP lama tidak lagi dapat diterapkan." }
        : {}),
    },
  });
  await catatAudit({
    aksi: "TEMPUS_DARI_KRONOLOGIS", penggunaId: olehId, objekJenis: "Perkara", objekId: perkaraId,
    detail: { dari: perkara.tempusMulai.toISOString(), ke: mulai.toISOString(), selesai: selesai?.toISOString() ?? null, rezimDari: perkara.rezimKuhp, rezimKe: rezim },
  });
  // Usia pihak saat tempus dapat berubah → analisis penempatan ulang
  const { analisisDanTempatkan } = await import("../penempatan/tempatkan");
  await analisisDanTempatkan(perkaraId, "KRONOLOGIS_BERUBAH", olehId);
  return { berubah: true, rezimBerubah };
}

// ───────────── Entri manual ─────────────

const waktu = z.string().min(1, "Waktu wajib diisi").transform((s, ctx) => {
  const d = new Date(s.length === 16 ? s + ":00+07:00" : s.length === 10 ? s + "T00:00:00+07:00" : s);
  if (isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: "Waktu tidak valid" });
  return d;
});
const opsional = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());

export const skemaEntri = z.object({
  jalur: z.enum(["PERISTIWA", "PENANGANAN"]),
  waktuMulai: waktu,
  waktuSelesai: opsional(waktu),
  perkiraan: z.boolean().default(false),
  tempat: opsional(z.string().trim().max(300)),
  lintang: opsional(z.coerce.number().min(-90).max(90)),
  bujur: opsional(z.coerce.number().min(-180).max(180)),
  perbuatan: z.string().trim().min(10, "Uraian perbuatan wajib diisi (min. 10 karakter)").max(2000),
  pihakIds: z.array(z.string()).default([]),
  unsurIds: z.array(z.string()).default([]),
  sumber: z.array(z.object({ dokumenId: z.string(), halaman: opsional(z.string().trim().max(50)), kutipan: opsional(z.string().trim().max(500)) })).default([]),
});

type IsiEntri = z.output<typeof skemaEntri>;

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatKronologis("Anda tidak berwenang mengubah kronologis perkara ini");
  }
  return perkara;
}

/** Unsur yang boleh ditautkan: unsur dari versi pasal yang disangkakan (diterapkan maupun pembanding). */
export async function unsurPerkara(perkaraId: string) {
  const pasal = await db.perkaraPasal.findMany({
    where: { perkaraId }, orderBy: { urutan: "asc" },
    include: { pasalVersi: { include: { pasal: { include: { uu: true } }, unsur: { orderBy: { urutan: "asc" } } } } },
  });
  return pasal.map((x) => ({ label: `Pasal ${x.pasalVersi.pasal.nomor} ${x.pasalVersi.pasal.uu.singkatan}`, unsur: x.pasalVersi.unsur }));
}

async function validasi(perkaraId: string, input: unknown): Promise<IsiEntri> {
  const r = skemaEntri.safeParse(input);
  if (!r.success) throw new GalatKronologis(r.error.issues.map((i) => i.message).slice(0, 2).join(" · "));
  const e = r.data;
  if (e.waktuSelesai && e.waktuSelesai < e.waktuMulai) throw new GalatKronologis("Waktu selesai tidak boleh sebelum waktu mulai");
  if (e.jalur === "PERISTIWA") {
    if (!e.tempat) throw new GalatKronologis("Entri peristiwa wajib menyebut tempat (locus)");
    if (!e.pihakIds.length) throw new GalatKronologis("Entri peristiwa wajib menautkan minimal satu pihak");
    if (!e.unsurIds.length) throw new GalatKronologis("Entri peristiwa wajib menautkan minimal satu unsur pasal");
  }
  const pihak = await db.pihak.count({ where: { perkaraId, id: { in: e.pihakIds } } });
  if (pihak !== new Set(e.pihakIds).size) throw new GalatKronologis("Ada pihak yang tidak terdaftar di perkara ini");
  const unsurSah = new Set((await unsurPerkara(perkaraId)).flatMap((x) => x.unsur.map((u) => u.id)));
  if (e.unsurIds.some((id) => !unsurSah.has(id))) throw new GalatKronologis("Unsur harus berasal dari pasal yang disangkakan");
  const dokIds = [...new Set(e.sumber.map((s) => s.dokumenId))];
  const dok = await db.dokumen.count({ where: { perkaraId, status: "AKTIF", id: { in: dokIds } } });
  if (dok !== dokIds.length) throw new GalatKronologis("Sumber harus dokumen aktif di berkas perkara ini");
  return e;
}

const potret = (e: { waktuMulai: Date; jalur: string; perbuatan: string; tempat: string | null }) => ({ waktu: e.waktuMulai.toISOString(), jalur: e.jalur, tempat: e.tempat, perbuatan: e.perbuatan });

export async function simpanEntri(p: Pengguna, perkaraId: string, input: unknown, entriId?: string) {
  await wajibUbah(p, perkaraId, entriId ? "ubah kronologis" : "tambah kronologis");
  const lama = entriId ? await db.entriKronologis.findFirst({ where: { id: entriId, perkaraId } }) : null;
  if (entriId && !lama) throw new GalatKronologis("Entri tidak ditemukan");
  if (lama?.asal === "OTOMATIS") throw new GalatKronologis("Entri otomatis mengikuti dokumen sumbernya — ubah metadata dokumennya");
  const e = await validasi(perkaraId, input);
  const kolom = { jalur: e.jalur, waktuMulai: e.waktuMulai, waktuSelesai: e.waktuSelesai ?? null, perkiraan: e.perkiraan, tempat: e.tempat ?? null, lintang: e.lintang ?? null, bujur: e.bujur ?? null, perbuatan: e.perbuatan };
  const relasi = {
    pihak: { create: [...new Set(e.pihakIds)].map((pihakId) => ({ pihakId })) },
    unsur: { create: [...new Set(e.unsurIds)].map((unsurId) => ({ unsurId })) },
    sumber: { create: e.sumber.map((s) => ({ dokumenId: s.dokumenId, halaman: s.halaman ?? null, kutipan: s.kutipan ?? null })) },
  };
  const entri = await db.$transaction(async (tx) => {
    if (lama) {
      await tx.entriPihak.deleteMany({ where: { entriId: lama.id } });
      await tx.entriUnsur.deleteMany({ where: { entriId: lama.id } });
      await tx.sumberEntri.deleteMany({ where: { entriId: lama.id } });
      return tx.entriKronologis.update({ where: { id: lama.id }, data: { ...kolom, ...relasi } });
    }
    return tx.entriKronologis.create({ data: { ...kolom, ...relasi, perkaraId, dibuatOlehId: p.id } });
  });
  const keyakinan = await hitungKeyakinan(entri.id);
  await catatAudit({
    aksi: lama ? "KRONOLOGIS_DIUBAH" : "KRONOLOGIS_DITAMBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId,
    detail: { entriId: entri.id, sebelum: lama ? potret(lama) : null, sesudah: potret(entri), sumber: e.sumber.length, keyakinan },
  });
  const tempus = await sinkronTempus(perkaraId, p.id);
  // K-02: periksa kontradiksi dengan entri lain (impor dinamis untuk menghindari impor melingkar)
  const { deteksiKontradiksi } = await import("../otomasi/kontradiksi");
  const kontradiksi = await deteksiKontradiksi(p, perkaraId);
  return { entriId: entri.id, keyakinan: (await db.entriKronologis.findUniqueOrThrow({ where: { id: entri.id } })).keyakinan, ...tempus, kontradiksiBaru: kontradiksi.baru };
}

export async function hapusEntri(p: Pengguna, entriId: string) {
  const e = await db.entriKronologis.findUnique({ where: { id: entriId }, include: { sumber: true } });
  if (!e) throw new GalatKronologis("Entri tidak ditemukan");
  await wajibUbah(p, e.perkaraId, "hapus kronologis");
  if (e.asal === "OTOMATIS") throw new GalatKronologis("Entri otomatis hanya hilang bila dokumen sumbernya dihapus");
  await db.entriKronologis.delete({ where: { id: entriId } });
  await catatAudit({ aksi: "KRONOLOGIS_DIHAPUS", penggunaId: p.id, objekJenis: "Perkara", objekId: e.perkaraId, detail: { entriId, potret: potret(e), sumber: e.sumber.map((s) => s.dokumenId) } });
  const tempus = await sinkronTempus(e.perkaraId, p.id);
  const { deteksiKontradiksi } = await import("../otomasi/kontradiksi");
  await deteksiKontradiksi(p, e.perkaraId);
  return tempus;
}

export async function tandaiBertentangan(p: Pengguna, entriId: string, ditandai: boolean, catatan: string) {
  const e = await db.entriKronologis.findUnique({ where: { id: entriId } });
  if (!e) throw new GalatKronologis("Entri tidak ditemukan");
  await wajibUbah(p, e.perkaraId, "tandai kronologis");
  if (ditandai && catatan.trim().length < 10) throw new GalatKronologis("Jelaskan pertentangannya (min. 10 karakter)");
  await db.entriKronologis.update({ where: { id: entriId }, data: { ditandaiBertentangan: ditandai, catatanBertentangan: ditandai ? catatan.trim() : null } });
  await catatAudit({ aksi: ditandai ? "KRONOLOGIS_BERTENTANGAN" : "KRONOLOGIS_PERTENTANGAN_DICABUT", penggunaId: p.id, objekJenis: "Perkara", objekId: e.perkaraId, detail: { entriId, catatan } });
  return hitungKeyakinan(entriId);
}

// ───────────── Tampilan & ekspor (K-04, K-05) ─────────────

export type FilterKronologis = { jalur?: string; pihakId?: string; unsurId?: string; keyakinan?: string };

export function whereKronologis(perkaraId: string, f: FilterKronologis): Prisma.EntriKronologisWhereInput {
  return {
    perkaraId,
    ...(f.jalur === "PERISTIWA" || f.jalur === "PENANGANAN" ? { jalur: f.jalur } : {}),
    ...(f.pihakId ? { pihak: { some: { pihakId: f.pihakId } } } : {}),
    ...(f.unsurId ? { unsur: { some: { unsurId: f.unsurId } } } : {}),
    ...(f.keyakinan && ["BELUM_DIDUKUNG", "SATU_SUMBER", "DIKONFIRMASI", "BERTENTANGAN"].includes(f.keyakinan) ? { keyakinan: f.keyakinan as KeyakinanKronologis } : {}),
  };
}

export const includeEntri = {
  pihak: { include: { pihak: true } },
  unsur: { include: { unsur: { include: { versi: { include: { pasal: { include: { uu: true } } } } } } } },
  sumber: { include: { dokumen: { include: { jenis: true } } } },
} satisfies Prisma.EntriKronologisInclude;

export async function daftarEntri(perkaraId: string, f: FilterKronologis = {}) {
  return db.entriKronologis.findMany({ where: whereKronologis(perkaraId, f), include: includeEntri, orderBy: [{ waktuMulai: "asc" }, { dibuatPada: "asc" }] });
}

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export function teksWaktu(d: Date, perkiraan: boolean) {
  const wib = new Date(d.getTime() + 7 * 3600_000);
  const tgl = d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
  const jam = `${String(wib.getUTCHours()).padStart(2, "0")}.${String(wib.getUTCMinutes()).padStart(2, "0")}`;
  const adaJam = jam !== "00.00";
  return `hari ${HARI[wib.getUTCDay()]} tanggal ${tgl}${adaJam ? ` ${perkiraan ? "sekitar " : ""}pukul ${jam} WIB` : perkiraan ? " (perkiraan)" : ""}`;
}

const KET_KEYAKINAN = { BELUM_DIDUKUNG: "belum didukung bukti", SATU_SUMBER: "satu sumber", DIKONFIRMASI: "dikonfirmasi ≥ 2 sumber", BERTENTANGAN: "bertentangan" } as const;

/** K-04: format naratif untuk resume. Nama pihak rentan disamarkan. */
export async function ekspor(perkaraId: string, format: "naratif" | "csv") {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  const entri = await daftarEntri(perkaraId);
  const pihak = (e: (typeof entri)[number]) => e.pihak.map((x) => namaTampil(x.pihak, perkara.tempusMulai)).join(", ");
  const sumber = (e: (typeof entri)[number]) => e.sumber.map((s) => `${s.dokumen.judul}${s.halaman ? ` hlm. ${s.halaman}` : ""}`).join("; ");
  if (format === "csv") {
    const sel = (v: string) => `"${v.replaceAll('"', '""')}"`;
    const baris = [["No", "Jalur", "Waktu", "Perkiraan", "Tempat", "Pihak", "Perbuatan", "Unsur", "Sumber", "Keyakinan"].map(sel).join(",")];
    entri.forEach((e, i) =>
      baris.push([String(i + 1), e.jalur, e.waktuMulai.toISOString(), e.perkiraan ? "ya" : "tidak", e.tempat ?? "", pihak(e), e.perbuatan, e.unsur.map((u) => u.unsur.teks).join("; "), sumber(e), KET_KEYAKINAN[e.keyakinan]].map(sel).join(",")),
    );
    return "﻿" + baris.join("\r\n");
  }
  const paragraf = (e: (typeof entri)[number]) =>
    `Pada ${teksWaktu(e.waktuMulai, e.perkiraan)}${e.waktuSelesai ? ` sampai dengan ${teksWaktu(e.waktuSelesai, e.perkiraan)}` : ""}` +
    `${e.tempat ? `, bertempat di ${e.tempat}` : ""}${e.pihak.length ? `, ${pihak(e)}` : ""}: ${e.perbuatan.replace(/\.$/, "")}.` +
    (e.sumber.length ? ` (Sumber: ${sumber(e)}.)` : " (Belum didukung bukti.)") +
    (e.keyakinan === "BERTENTANGAN" ? ` [Bertentangan: ${e.catatanBertentangan}]` : "");
  const peristiwa = entri.filter((e) => e.jalur === "PERISTIWA");
  const penanganan = entri.filter((e) => e.jalur === "PENANGANAN");
  return [
    `KRONOLOGIS PERKARA`, `${perkara.nomorLp} — ${perkara.judul}`, "",
    "I. KRONOLOGIS PERISTIWA", ...(peristiwa.length ? peristiwa.map((e, i) => `${i + 1}. ${paragraf(e)}`) : ["(belum ada entri)"]), "",
    "II. KRONOLOGIS PENANGANAN", ...(penanganan.length ? penanganan.map((e, i) => `${i + 1}. ${paragraf(e)}`) : ["(belum ada entri)"]),
  ].join("\n");
}
