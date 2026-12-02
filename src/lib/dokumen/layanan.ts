/**
 * Dokumen berkas perkara (fase 4, B-06): unggah, versi, hash, OCR, jejak audit.
 * Dokumen tidak pernah dihapus permanen; penghapusan bersifat lunak dan beralasan.
 */
import { z } from "zod";
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, tampilanTerbatas, wherePerkara } from "../akses";
import { bacaBerkas, simpanBerkas, ukuranMaksByte } from "../penyimpanan";
import { deteksiJenis, namaFileAman } from "./deteksi";
import { ekstrakTeks } from "./ocr";
import { ekstrakNomor, ekstrakTanggal } from "./ekstrak";
import { hitungUlangKeyakinanDokumen, sinkronEntriPenanganan } from "../kronologis/layanan";
import { dokumenBuktiDihapus } from "../rtls/layanan";

export class GalatDokumen extends Error {}

export type BerkasMasuk = { nama: string; isi: Buffer };

const tanggal = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal dokumen tidak valid").transform((s) => new Date(s + "T00:00:00+07:00")).optional(),
);
const teksOpsional = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).trim()), z.string().optional());

export const skemaMetadata = z.object({
  jenisKode: z.string().min(1, "Jenis dokumen wajib dipilih"),
  judul: z.string().trim().min(3, "Judul dokumen wajib diisi (min. 3 karakter)").max(200),
  nomorSurat: teksOpsional,
  tanggalDokumen: tanggal,
  pihakId: teksOpsional,
});

/** Hak atas dokumen perkara: lihat isi, ubah/unggah, atau hanya daftar isi (Mindik: sampul & penomoran). */
export async function hakDokumen(p: Pengguna, perkaraId: string) {
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] } });
  if (!perkara) return { perkara: null, lihatIsi: false, ubah: false };
  const terbatas = tampilanTerbatas(p);
  return { perkara, lihatIsi: !terbatas, ubah: !terbatas && (await bolehUbahPerkara(p, perkara)) };
}

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const h = await hakDokumen(p, perkaraId);
  if (!h.ubah) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatDokumen("Anda tidak berwenang mengubah berkas perkara ini");
  }
  return h.perkara!;
}

function periksaBerkas(f: BerkasMasuk) {
  if (!f.isi.length) throw new GalatDokumen("File kosong");
  if (f.isi.length > ukuranMaksByte()) throw new GalatDokumen(`Ukuran file melebihi batas ${Math.round(ukuranMaksByte() / 1048576)} MB`);
  const jenis = deteksiJenis(f.isi, f.nama);
  if (!jenis) throw new GalatDokumen("Jenis file tidak didukung atau isi tidak sesuai ekstensinya (PDF, PNG, JPG, TXT, DOCX, XLSX)");
  return jenis;
}

async function validasiMetadata(perkaraId: string, input: unknown) {
  const r = skemaMetadata.safeParse(input);
  if (!r.success) throw new GalatDokumen(r.error.issues[0].message);
  const m = r.data;
  const jenis = await db.jenisDokumen.findUnique({ where: { kode: m.jenisKode } });
  if (!jenis || !jenis.aktif) throw new GalatDokumen("Jenis dokumen tidak dikenal");
  if (m.pihakId && !(await db.pihak.findFirst({ where: { id: m.pihakId, perkaraId } }))) throw new GalatDokumen("Pihak tidak terdaftar di perkara ini");
  if (jenis.perluPihak && !m.pihakId) throw new GalatDokumen(`${jenis.nama} wajib menyebut pihak yang bersangkutan`);
  return { ...m, jenis };
}

export async function unggahDokumen(p: Pengguna, perkaraId: string, input: unknown, berkas: BerkasMasuk) {
  await wajibUbah(p, perkaraId, "unggah dokumen");
  const m = await validasiMetadata(perkaraId, input);
  const jenisFile = periksaBerkas(berkas);
  const simpan = await simpanBerkas(berkas.isi);
  const dok = await db.dokumen.create({
    data: {
      perkaraId, jenisKode: m.jenisKode, judul: m.judul, nomorSurat: m.nomorSurat ?? null, tanggalDokumen: m.tanggalDokumen ?? null,
      sumberTanggal: m.tanggalDokumen ? "MANUAL" : null, sumberNomor: m.nomorSurat ? "MANUAL" : null, pihakId: m.pihakId ?? null, dibuatOlehId: p.id,
      versi: {
        create: {
          versi: 1, kunciPenyimpanan: simpan.kunci, sha256: simpan.sha256, ukuran: simpan.ukuran, mime: jenisFile.mime,
          namaFile: namaFileAman(berkas.nama, jenisFile.ekstensi), statusOcr: jenisFile.ocr ? "MENUNGGU" : "TIDAK_DIDUKUNG", diunggahOlehId: p.id,
        },
      },
    },
    include: { versi: true },
  });
  await catatAudit({ aksi: "DOKUMEN_DIUNGGAH", penggunaId: p.id, objekJenis: "Dokumen", objekId: dok.id, detail: { perkaraId, jenis: m.jenisKode, versi: 1, sha256: simpan.sha256, ukuran: simpan.ukuran } });
  await sinkronEntriPenanganan(dok.id, p.id);
  return { dokumenId: dok.id, versiId: dok.versi[0].id, perluOcr: !!jenisFile.ocr };
}

export async function unggahVersiBaru(p: Pengguna, dokumenId: string, catatanPerubahan: string, berkas: BerkasMasuk) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId }, include: { versi: { orderBy: { versi: "desc" }, take: 1 } } });
  if (!dok) throw new GalatDokumen("Dokumen tidak ditemukan");
  await wajibUbah(p, dok.perkaraId, "unggah versi dokumen");
  if (dok.status !== "AKTIF") throw new GalatDokumen("Dokumen sudah dihapus");
  if (catatanPerubahan.trim().length < 5) throw new GalatDokumen("Catatan perubahan wajib diisi (min. 5 karakter)");
  const jenisFile = periksaBerkas(berkas);
  const simpan = await simpanBerkas(berkas.isi);
  if (dok.versi[0]?.sha256 === simpan.sha256) throw new GalatDokumen("Isi file sama persis dengan versi terakhir");
  const versi = (dok.versi[0]?.versi ?? 0) + 1;
  const v = await db.dokumenVersi.create({
    data: {
      dokumenId, versi, kunciPenyimpanan: simpan.kunci, sha256: simpan.sha256, ukuran: simpan.ukuran, mime: jenisFile.mime,
      namaFile: namaFileAman(berkas.nama, jenisFile.ekstensi), statusOcr: jenisFile.ocr ? "MENUNGGU" : "TIDAK_DIDUKUNG",
      catatanPerubahan: catatanPerubahan.trim(), diunggahOlehId: p.id,
    },
  });
  // Isi berubah → tanda tangan & cap wajib diperiksa ulang terhadap fisik versi baru (B-04)
  await db.dokumen.update({ where: { id: dokumenId }, data: { diubahPada: new Date(), ditandatangani: false, dicap: false, formilOlehId: null, formilPada: null } });
  await catatAudit({ aksi: "DOKUMEN_VERSI_BARU", penggunaId: p.id, objekJenis: "Dokumen", objekId: dokumenId, detail: { versi, sha256: simpan.sha256, sebelumnya: dok.versi[0]?.sha256 ?? null, catatan: catatanPerubahan, formilDireset: dok.ditandatangani || dok.dicap } });
  return { versiId: v.id, versi, perluOcr: !!jenisFile.ocr };
}

export async function ubahMetadata(p: Pengguna, dokumenId: string, input: unknown) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId } });
  if (!dok) throw new GalatDokumen("Dokumen tidak ditemukan");
  await wajibUbah(p, dok.perkaraId, "ubah metadata dokumen");
  if (dok.status !== "AKTIF") throw new GalatDokumen("Dokumen sudah dihapus");
  const m = await validasiMetadata(dok.perkaraId, input);
  const baru = { jenisKode: m.jenisKode, judul: m.judul, nomorSurat: m.nomorSurat ?? null, tanggalDokumen: m.tanggalDokumen ?? null, pihakId: m.pihakId ?? null };
  const berubah = (Object.keys(baru) as (keyof typeof baru)[]).filter((k) => String(baru[k] ?? "") !== String(dok[k] ?? ""));
  if (!berubah.length) return;
  await db.dokumen.update({
    where: { id: dokumenId },
    data: {
      ...baru,
      sumberTanggal: berubah.includes("tanggalDokumen") ? (baru.tanggalDokumen ? "MANUAL" : null) : dok.sumberTanggal,
      sumberNomor: berubah.includes("nomorSurat") ? (baru.nomorSurat ? "MANUAL" : null) : dok.sumberNomor,
    },
  });
  await catatAudit({
    aksi: "DOKUMEN_METADATA_DIUBAH", penggunaId: p.id, objekJenis: "Dokumen", objekId: dokumenId,
    detail: Object.fromEntries(berubah.map((k) => [k, { dari: dok[k] instanceof Date ? (dok[k] as Date).toISOString() : (dok[k] ?? null), ke: baru[k] instanceof Date ? (baru[k] as Date).toISOString() : (baru[k] ?? null) }])),
  });
  await sinkronEntriPenanganan(dokumenId, p.id);
}

export async function hapusDokumen(p: Pengguna, dokumenId: string, alasan: string) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId } });
  if (!dok) throw new GalatDokumen("Dokumen tidak ditemukan");
  await wajibUbah(p, dok.perkaraId, "hapus dokumen");
  if (dok.status !== "AKTIF") throw new GalatDokumen("Dokumen sudah dihapus");
  if (alasan.trim().length < 10) throw new GalatDokumen("Alasan penghapusan wajib diisi (min. 10 karakter)");
  await db.dokumen.update({ where: { id: dokumenId }, data: { status: "DIHAPUS", alasanHapus: alasan.trim(), dihapusOlehId: p.id, dihapusPada: new Date() } });
  await catatAudit({ aksi: "DOKUMEN_DIHAPUS", penggunaId: p.id, objekJenis: "Dokumen", objekId: dokumenId, detail: { perkaraId: dok.perkaraId, alasan } });
  await sinkronEntriPenanganan(dokumenId, p.id);
  await hitungUlangKeyakinanDokumen(dokumenId);
  await dokumenBuktiDihapus(dokumenId, p.id);
}

/** B-04: penyidik mencocokkan dokumen dengan fisiknya — tanda tangan, cap, dan tanggal/nomor hasil OCR. */
export async function periksaFormil(p: Pengguna, dokumenId: string, isian: { ditandatangani: boolean; dicap: boolean; cocokkanOcr: boolean }) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId } });
  if (!dok) throw new GalatDokumen("Dokumen tidak ditemukan");
  await wajibUbah(p, dok.perkaraId, "periksa formil dokumen");
  if (dok.status !== "AKTIF") throw new GalatDokumen("Dokumen sudah dihapus");
  const data = {
    ditandatangani: isian.ditandatangani, dicap: isian.dicap, formilOlehId: p.id, formilPada: new Date(),
    ...(isian.cocokkanOcr && dok.sumberTanggal === "OCR" ? { sumberTanggal: "MANUAL" as const } : {}),
    ...(isian.cocokkanOcr && dok.sumberNomor === "OCR" ? { sumberNomor: "MANUAL" as const } : {}),
  };
  await db.dokumen.update({ where: { id: dokumenId }, data });
  await catatAudit({
    aksi: "DOKUMEN_FORMIL_DIPERIKSA", penggunaId: p.id, objekJenis: "Dokumen", objekId: dokumenId,
    detail: { ditandatangani: isian.ditandatangani, dicap: isian.dicap, ocrDicocokkan: isian.cocokkanOcr && (dok.sumberTanggal === "OCR" || dok.sumberNomor === "OCR") },
  });
}

/** Membaca isi versi untuk ditampilkan/diunduh (dengan pemeriksaan hak & integritas). */
export async function bacaVersi(p: Pengguna, versiId: string) {
  const v = await db.dokumenVersi.findUnique({ where: { id: versiId }, include: { dokumen: true } });
  if (!v) return null;
  const h = await hakDokumen(p, v.dokumen.perkaraId);
  if (!h.lihatIsi) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Dokumen", objekId: v.dokumenId, detail: { versiId } });
    return null;
  }
  return { versi: v, isi: await bacaBerkas(v.kunciPenyimpanan, v.sha256) };
}

// ───────────── OCR ─────────────

/** Memproses OCR satu versi. Aman dipanggil bersamaan: hanya satu pemroses yang berhasil "mengklaim" versi. */
export async function prosesOcrVersi(versiId: string) {
  const klaim = await db.dokumenVersi.updateMany({
    where: { id: versiId, OR: [{ statusOcr: "MENUNGGU" }, { statusOcr: "DIPROSES", ocrSelesaiPada: null, diunggahPada: { lt: new Date(Date.now() - 15 * 60_000) } }] },
    data: { statusOcr: "DIPROSES" },
  });
  if (!klaim.count) return null;
  const v = await db.dokumenVersi.findUniqueOrThrow({ where: { id: versiId }, include: { dokumen: { include: { versi: { orderBy: { versi: "desc" }, take: 1 } } } } });
  try {
    const isi = await bacaBerkas(v.kunciPenyimpanan, v.sha256);
    const jenis = deteksiJenis(isi, v.namaFile);
    if (!jenis?.ocr) throw new Error("Jenis file tidak didukung OCR");
    const hasil = await ekstrakTeks(isi, jenis);
    await db.dokumenVersi.update({ where: { id: versiId }, data: { statusOcr: "SELESAI", teksOcr: hasil.teks, jumlahHalaman: hasil.halaman, catatanOcr: hasil.catatan, ocrSelesaiPada: new Date() } });

    // Isi otomatis tanggal & nomor dari versi terbaru bila belum diisi (ditandai sumberTanggal = OCR)
    const dok = v.dokumen;
    if (dok.versi[0]?.id === versiId && dok.status === "AKTIF") {
      const tgl = dok.tanggalDokumen ? null : ekstrakTanggal(hasil.teks);
      const nomor = dok.nomorSurat ? null : ekstrakNomor(hasil.teks);
      if (tgl || nomor) {
        await db.dokumen.update({ where: { id: dok.id }, data: { ...(tgl ? { tanggalDokumen: tgl, sumberTanggal: "OCR" as const } : {}), ...(nomor ? { nomorSurat: nomor, sumberNomor: "OCR" as const } : {}) } });
        await catatAudit({ aksi: "DOKUMEN_DIISI_OCR", objekJenis: "Dokumen", objekId: dok.id, detail: { tanggal: tgl?.toISOString() ?? null, nomor } });
        await sinkronEntriPenanganan(dok.id);
      }
    }
    await catatAudit({ aksi: "OCR_SELESAI", objekJenis: "Dokumen", objekId: v.dokumenId, detail: { versi: v.versi, halaman: hasil.halaman, karakter: hasil.teks.length } });
    // Screening BAP otomatis: kontribusi BAP ke unsur pasal & goal perkara (saran, tidak fatal bila gagal)
    if (dok.versi[0]?.id === versiId)
      await import("../otomasi/screening")
        .then(async (m) => { if (await m.screeningVersi(versiId)) await m.analisisAiVersi(versiId); })
        .catch((e) => console.error("screening BAP", versiId, e));
    return "SELESAI" as const;
  } catch (e) {
    await db.dokumenVersi.update({ where: { id: versiId }, data: { statusOcr: "GAGAL", catatanOcr: (e as Error).message.slice(0, 500), ocrSelesaiPada: new Date() } });
    await catatAudit({ aksi: "OCR_GAGAL", objekJenis: "Dokumen", objekId: v.dokumenId, detail: { versi: v.versi, galat: (e as Error).message.slice(0, 200) } });
    return "GAGAL" as const;
  }
}

/** Memproses antrean OCR (versi MENUNGGU, atau DIPROSES yang macet > 15 menit). */
export async function prosesAntreanOcr(batas = 20) {
  const antre = await db.dokumenVersi.findMany({
    where: { OR: [{ statusOcr: "MENUNGGU" }, { statusOcr: "DIPROSES", ocrSelesaiPada: null, diunggahPada: { lt: new Date(Date.now() - 15 * 60_000) } }] },
    orderBy: { diunggahPada: "asc" },
    take: batas,
    select: { id: true },
  });
  const hasil = [];
  for (const a of antre) hasil.push(await prosesOcrVersi(a.id));
  return hasil;
}
