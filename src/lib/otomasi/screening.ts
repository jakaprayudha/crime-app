/**
 * Screening BAP otomatis: setelah OCR selesai, teks BAP dicocokkan dengan unsur pasal yang diterapkan sehingga
 * penyidik langsung tahu kontribusi BAP itu ke goal perkara (unsur terbukti → P-21).
 *
 * - Analisis berbasis kamus indikator (data/hukum/indikator-unsur.json) + kecocokan kata dasar dari teks unsur.
 * - Kalimat pertanyaan penyidik diberi bobot kecil; yang dihitung terutama jawaban/keterangan terperiksa.
 * - Hasil selalu SARAN: baru masuk matriks unsur (B-03) setelah diterima penyidik/Kanit. Saran yang ditolak tidak diusulkan ulang.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, type JenisAlatBukti, type Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { kirimNotifikasi } from "../notifikasi";
import { hitungMatriks, MIN_ALAT_BUKTI, tautkanBukti, unsurDiterapkan } from "../berkas/matriks";
import { analisisAi, GalatAi, modeAi, penyamaranAktif, type HasilAiMentah, type PemanggilAi } from "./ai";

export class GalatScreening extends Error {}

// ───────────── Analisis teks (murni, tanpa basis data) ─────────────

export type Aturan = { nama: string; cocok: string; indikator: string[] };
export type Kutipan = { teks: string; halaman: number | null; kata: string[] };
export type Tingkat = "TINGGI" | "SEDANG" | "RENDAH";
export type HasilUnsur = { unsurId: string; skor: number; tingkat: Tingkat; kutipan: Kutipan[] };
export type HasilAnalisis = { jenis: "BAP_SAKSI" | "BAP_TERSANGKA" | "BAP_AHLI" | null; namaTerperiksa: string | null; unsur: HasilUnsur[] };

let cacheAturan: Aturan[] | null = null;
export function muatAturan(): Aturan[] {
  if (!cacheAturan) {
    const berkas = path.join(process.cwd(), "data/hukum/indikator-unsur.json");
    cacheAturan = (JSON.parse(readFileSync(berkas, "utf8")) as { aturan: Aturan[] }).aturan;
  }
  return cacheAturan;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "/regex/" → RegExp; kata ≥ 5 huruf cocok dengan imbuhan (transfer ↔ mentransfer); kata pendek harus utuh. */
export function polaIndikator(i: string): RegExp {
  if (i.length > 2 && i.startsWith("/") && i.endsWith("/")) return new RegExp(i.slice(1, -1), "i");
  return i.length >= 5 ? new RegExp(esc(i), "i") : new RegExp(`\\b${esc(i)}\\b`, "i");
}

const UMUM = new Set(["setiap", "orang", "barang", "siapa", "atau", "dan", "sesuatu", "dsb", "diri", "sendiri", "lain", "secara", "hukum", "yang", "dengan", "untuk", "dalam", "sebagian", "seluruhnya", "suatu", "bagi", "ayat", "angka", "huruf", "pasal", "tindak", "pidana", "unsur"]);
/** Kata dasar sederhana bahasa Indonesia (cukup untuk pencocokan kasar). */
export function kataDasar(w: string) {
  let s = w.toLowerCase();
  for (const a of ["meng", "meny", "mem", "men", "me", "di", "ber", "ter", "per", "pe"]) if (s.startsWith(a) && s.length - a.length >= 4) { s = s.slice(a.length); break; }
  for (const a of ["kan", "nya", "an", "i"]) if (s.endsWith(a) && s.length - a.length >= 4) { s = s.slice(0, -a.length); break; }
  return s;
}
const kataKata = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4);

type Segmen = { teks: string; halaman: number | null; bobot: number; dasar: Set<string> };

/** Pecah teks OCR (penanda "--- Halaman N ---") menjadi kalimat/baris; pertanyaan penyidik diberi bobot kecil. */
export function segmenkan(teks: string): Segmen[] {
  const hasil: Segmen[] = [];
  const bagian = teks.split(/^---\s*Halaman\s+(\d+)\s*---\s*$/m);
  const halamanan: [number | null, string][] = bagian.length > 1 ? [] : [[null, teks]];
  for (let i = 1; i < bagian.length; i += 2) halamanan.push([Number(bagian[i]), bagian[i + 1] ?? ""]);
  for (const [halaman, isi] of halamanan) {
    for (const baris of isi.split(/\n+/)) {
      for (const k of baris.split(/(?<=[.!?;])\s+(?=[A-Z0-9"“(])/)) {
        const t = k.replace(/\s+/g, " ").trim();
        if (t.length < 12) continue;
        const tanya = /^(\d+\s*[.)]\s*)?(pertanyaan|tanya|t|p)\s*[:.]/i.test(t) || /\?\s*$/.test(t);
        hasil.push({ teks: t.slice(0, 400), halaman, bobot: tanya ? 0.3 : 1, dasar: new Set(kataKata(t).map(kataDasar)) });
      }
    }
  }
  return hasil;
}

const NEGASI = /\b(tidak|bukan|belum|tak|tanpa|tidak pernah)\s+(\w+\s+)?$/i;

function nilaiSegmen(s: Segmen, pola: { pola: RegExp; negatif: boolean }[], dasarUnsur: string[]) {
  let skor = 0;
  const kata: string[] = [];
  for (const { pola: re, negatif } of pola) {
    const m = re.exec(s.teks);
    if (!m) continue;
    const sebelum = s.teks.slice(Math.max(0, m.index - 25), m.index);
    skor += !negatif && NEGASI.test(sebelum) ? 0.3 : 1;
    kata.push(m[0]);
  }
  const dasarCocok = dasarUnsur.filter((d) => s.dasar.has(d));
  if (dasarCocok.length >= 2 || dasarCocok.some((d) => d.length >= 7)) {
    skor += dasarCocok.length * 0.75;
    kata.push(...dasarCocok);
  }
  return { skor: skor * s.bobot, kata: [...new Set(kata)] };
}

export function tingkatDari(skor: number): Tingkat | null {
  return skor >= 3 ? "TINGGI" : skor >= 1.5 ? "SEDANG" : skor >= 0.9 ? "RENDAH" : null;
}

export function deteksiJenis(teks: string): HasilAnalisis["jenis"] {
  const awal = teks.slice(0, 4000);
  const m = /berita\s+acara\s+pemeriksaan\s*[(\-–]?\s*(saksi|tersangka|ahli)/i.exec(awal) ?? /diperiksa\s+(?:dan\s+didengar\s+keterangannya\s+)?sebagai\s+(saksi|tersangka|ahli)/i.exec(awal);
  return m ? (`BAP_${m[1].toUpperCase()}` as HasilAnalisis["jenis"]) : null;
}

export function deteksiNama(teks: string): string | null {
  const m = /(?:^|\n)\s*(?:\d+\s*[.)]\s*)?nama\s*(?:lengkap)?\s*:\s*([^\n,;:]{3,60})/i.exec(teks.slice(0, 5000));
  return m ? m[1].replace(/\s+(alias|als\.?)\s+.*$/i, "").replace(/\s+/g, " ").trim() : null;
}

/** Cocokkan nama terperiksa dengan pihak perkara (abaikan gelar & huruf besar/kecil). */
export function cocokkanPihak<T extends { id: string; nama: string }>(nama: string | null, pihak: T[]): T | null {
  if (!nama) return null;
  const n = (s: string) => s.toLowerCase().replace(/\b(dr|ir|h|hj|drs|prof|s\.?\w{1,4}|m\.?\w{1,4})\.?\b/g, " ").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 2);
  const a = n(nama);
  let terbaik: T | null = null, nilai = 0;
  for (const p of pihak) {
    const b = n(p.nama);
    if (!a.length || !b.length) continue;
    const sama = a.filter((w) => b.includes(w)).length;
    const j = sama / new Set([...a, ...b]).size;
    if ((a.join(" ") === b.join(" ") ? 1 : j) > nilai) { nilai = a.join(" ") === b.join(" ") ? 1 : j; terbaik = p; }
  }
  return nilai >= 0.5 ? terbaik : null;
}

export function analisisBap(teks: string, unsur: { id: string; teks: string }[], aturan = muatAturan()): HasilAnalisis {
  const segmen = segmenkan(teks);
  const hasil: HasilUnsur[] = [];
  for (const u of unsur) {
    const pola = aturan.filter((a) => new RegExp(a.cocok, "i").test(u.teks.trim()))
      .flatMap((a) => a.indikator.map((i) => ({ pola: polaIndikator(i), negatif: /^\/?(tidak|tanpa|bukan)/i.test(i) })));
    const dasarUnsur = [...new Set(kataKata(u.teks).filter((w) => !UMUM.has(w)).map(kataDasar))];
    const nilai = segmen.map((s) => ({ s, ...nilaiSegmen(s, pola, dasarUnsur) })).filter((x) => x.skor > 0).sort((a, b) => b.skor - a.skor);
    const skor = Math.round(((nilai[0]?.skor ?? 0) + 0.5 * (nilai[1]?.skor ?? 0) + 0.25 * (nilai[2]?.skor ?? 0)) * 100) / 100;
    const tingkat = tingkatDari(skor);
    if (!tingkat) continue;
    hasil.push({ unsurId: u.id, skor, tingkat, kutipan: nilai.slice(0, 2).map((x) => ({ teks: x.s.teks.slice(0, 280), halaman: x.s.halaman, kata: x.kata })) });
  }
  return { jenis: deteksiJenis(teks), namaTerperiksa: deteksiNama(teks), unsur: hasil };
}

// ───────────── Layanan ─────────────

const ALAT_BUKTI_BAP: Record<string, JenisAlatBukti> = { BAP_SAKSI: "KETERANGAN_SAKSI", BAP_TERSANGKA: "KETERANGAN_TERSANGKA", BAP_AHLI: "KETERANGAN_AHLI" };

/** Dokumen dianggap BAP bila jenisnya di bagian BAP atau teksnya berjudul "Berita Acara Pemeriksaan". */
export const tampakBap = (bagian: string, teks: string) => bagian === "BAP" || /berita\s+acara\s+pemeriksaan/i.test(teks.slice(0, 4000));

/** Jalankan screening untuk satu versi dokumen (dipanggil otomatis setelah OCR selesai). */
export async function screeningVersi(versiId: string, olehId?: string) {
  const v = await db.dokumenVersi.findUnique({ where: { id: versiId }, include: { dokumen: { include: { jenis: true, perkara: { include: { pihak: true } } } } } });
  if (!v || v.statusOcr !== "SELESAI" || !v.teksOcr || v.dokumen.status !== "AKTIF") return null;
  const dok = v.dokumen;
  if (!tampakBap(dok.jenis.bagian, v.teksOcr)) return null;

  const grup = await unsurDiterapkan(dok.perkaraId);
  const unsur = grup.flatMap((g) => g.unsur);
  const analisis = analisisBap(v.teksOcr, unsur);
  const pihak = cocokkanPihak(analisis.namaTerperiksa, dok.perkara.pihak);

  // Jangan usulkan unsur yang sudah ditautkan ke dokumen ini atau pernah diputuskan (diterima/ditolak)
  const [tertaut, diputuskan] = await Promise.all([
    db.buktiUnsur.findMany({ where: { dokumenId: dok.id }, select: { unsurId: true } }),
    db.saranScreening.findMany({ where: { dokumenId: dok.id, status: { not: "SARAN" } }, select: { unsurId: true } }),
  ]);
  const lewati = new Set([...tertaut, ...diputuskan].map((x) => x.unsurId));
  const saran = analisis.unsur.filter((u) => !lewati.has(u.unsurId));

  const s = await db.$transaction(async (tx) => {
    // Saran yang belum diputuskan dari versi lama dokumen ini sudah tidak berlaku
    await tx.saranScreening.deleteMany({ where: { dokumenId: dok.id, status: "SARAN" } });
    const ai = modeAi();
    const data = {
      jenisTerdeteksi: analisis.jenis, namaTerperiksa: analisis.namaTerperiksa, pihakId: pihak?.id ?? null,
      statusAi: ai === "NONAKTIF" ? "TIDAK_AKTIF" : "PROSES", modeAi: ai === "NONAKTIF" ? null : ai, disamarkan: ai === "NONAKTIF" ? null : penyamaranAktif(),
      modelAi: null, ringkasanAi: null, pertanyaanLanjutan: Prisma.DbNull, catatanAi: null, aiSelesaiPada: null,
    };
    const scr = await tx.screeningBap.upsert({ where: { versiId }, update: { ...data, dibuatPada: new Date() }, create: { ...data, dokumenId: dok.id, versiId } });
    if (saran.length)
      await tx.saranScreening.createMany({
        data: saran.map((u) => ({ screeningId: scr.id, perkaraId: dok.perkaraId, dokumenId: dok.id, unsurId: u.unsurId, skor: u.skor, tingkat: u.tingkat, kutipan: u.kutipan as unknown as Prisma.InputJsonValue })),
        skipDuplicates: true,
      });
    return scr;
  });

  const kuat = saran.filter((x) => x.tingkat !== "RENDAH").length;
  await catatAudit({
    aksi: "SCREENING_BAP", penggunaId: olehId, objekJenis: "Dokumen", objekId: dok.id,
    detail: { versi: v.versi, jenis: analisis.jenis, terperiksa: analisis.namaTerperiksa, pihakCocok: pihak?.id ?? null, saran: saran.length, kuat, unsurDiperiksa: unsur.length },
  });
  // Bila AI aktif, notifikasi dikirim setelah analisis AI selesai (analisisAiVersi)
  if (kuat > 0 && !olehId && modeAi() === "NONAKTIF") await beritahu(versiId, kuat, unsur.length, "kamus");
  return { screeningId: s.id, versiId, ...analisis, pihakId: pihak?.id ?? null, saran: saran.length, kuat };
}

async function beritahu(versiId: string, kuat: number, totalUnsur: number, sumber: "kamus" | "AI") {
  const v = await db.dokumenVersi.findUnique({ where: { id: versiId }, include: { dokumen: true } });
  if (!v) return;
  const m = await hitungMatriks(v.dokumen.perkaraId);
  await kirimNotifikasi([v.diunggahOlehId], {
    jenis: "SCREENING_BAP",
    judul: `Screening BAP${sumber === "AI" ? " (AI)" : ""}: ${kuat} unsur tampak didukung`,
    isi: `${v.dokumen.judul} — ${kuat} dari ${totalUnsur} unsur pasal tampak didukung. Unsur terbukti saat ini ${m.terbukti}/${m.total}. Tinjau & terima saran untuk memperbarui goal perkara.`,
    tautan: `/perkara/${v.dokumen.perkaraId}/dokumen/${v.dokumenId}`,
    kunci: `screening:${versiId}`,
  });
}

/** Hasil kamus dalam bentuk jawaban AI — dipakai mode SIMULASI (tanpa layanan eksternal). */
function simulasiDariKamus(teks: string, unsur: { id: string; teks: string }[]): HasilAiMentah {
  const a = analisisBap(teks, unsur);
  return {
    jenis_bap: a.jenis ?? "TIDAK_JELAS",
    ringkasan: "[SIMULASI] Ringkasan dibuat tanpa AI — atur AI_SCREENING_MODE=AKTIF untuk analisis Claude.",
    unsur: unsur.map((u, i) => {
      const h = a.unsur.find((x) => x.unsurId === u.id);
      return h
        ? { kode: `U${i + 1}`, penilaian: "MENDUKUNG" as const, kekuatan: h.tingkat === "TINGGI" ? ("KUAT" as const) : h.tingkat === "SEDANG" ? ("SEDANG" as const) : ("LEMAH" as const), alasan: "[SIMULASI] Berdasarkan kata indikator.", kutipan: h.kutipan.map((k) => k.teks) }
        : { kode: `U${i + 1}`, penilaian: "TIDAK_DIBAHAS" as const, kekuatan: "LEMAH" as const, alasan: "", kutipan: [] };
    }),
    pertanyaan_lanjutan: unsur.flatMap((u, i) => (a.unsur.some((x) => x.unsurId === u.id && x.tingkat !== "RENDAH") ? [] : [{ kode: `U${i + 1}`, pertanyaan: `[SIMULASI] Gali keterangan terperiksa terkait unsur “${u.teks}”.` }])),
  };
}

/**
 * Lapis AI: analisis BAP dengan Claude (teks disamarkan) lalu ganti saran kamus yang belum diputuskan dengan saran AI.
 * Bila gagal, saran kamus tetap berlaku dan alasan kegagalan dicatat.
 */
export async function analisisAiVersi(versiId: string, opsi: { pemanggil?: PemanggilAi; olehId?: string } = {}) {
  const mode = modeAi();
  if (mode === "NONAKTIF") return null;
  const scr = await db.screeningBap.findUnique({ where: { versiId }, include: { versi: true, dokumen: { include: { perkara: { include: { pihak: true } } } } } });
  if (!scr || !scr.versi.teksOcr) return null;
  const dok = scr.dokumen;
  const grup = await unsurDiterapkan(dok.perkaraId);
  const unsur = grup.flatMap((g) => g.unsur.map((u) => ({ id: u.id, teks: u.teks, pasal: g.label })));
  const mulai = Date.now();
  await db.screeningBap.update({ where: { id: scr.id }, data: { statusAi: "PROSES", modeAi: mode, disamarkan: penyamaranAktif(), catatanAi: null } });
  try {
    const h = await analisisAi(scr.versi.teksOcr, unsur, dok.perkara.pihak.map((p) => p.nama), { pemanggil: opsi.pemanggil, mode, simulasi: () => simulasiDariKamus(scr.versi.teksOcr!, unsur) });
    const [tertaut, diputuskan] = await Promise.all([
      db.buktiUnsur.findMany({ where: { dokumenId: dok.id }, select: { unsurId: true } }),
      db.saranScreening.findMany({ where: { dokumenId: dok.id, status: { not: "SARAN" } }, select: { unsurId: true } }),
    ]);
    // Unsur yang sudah diputuskan tidak diusulkan ulang; peringatan MEMBANTAH tetap tampil walau BAP sudah ditautkan ke unsur itu
    const sudahPutus = new Set(diputuskan.map((x) => x.unsurId)), sudahTaut = new Set(tertaut.map((x) => x.unsurId));
    const saran = h.unsur.filter((u) => !sudahPutus.has(u.unsurId) && (u.arah === "MEMBANTAH" || !sudahTaut.has(u.unsurId)));
    const sumber = h.mode === "SIMULASI" ? "SIMULASI" : "AI";
    await db.$transaction(async (tx) => {
      await tx.saranScreening.deleteMany({ where: { screeningId: scr.id, status: "SARAN" } });
      if (saran.length)
        await tx.saranScreening.createMany({
          data: saran.map((u) => ({
            screeningId: scr.id, perkaraId: dok.perkaraId, dokumenId: dok.id, unsurId: u.unsurId, sumber, arah: u.arah, alasan: u.alasan,
            skor: u.tingkat === "TINGGI" ? 3 : u.tingkat === "SEDANG" ? 2 : 1, tingkat: u.tingkat, kutipan: u.kutipan as unknown as Prisma.InputJsonValue,
          })),
          skipDuplicates: true,
        });
      await tx.screeningBap.update({
        where: { id: scr.id },
        data: {
          statusAi: "SELESAI", modelAi: h.model, ringkasanAi: h.ringkasan, aiSelesaiPada: new Date(), catatanAi: null,
          pertanyaanLanjutan: h.pertanyaan as unknown as Prisma.InputJsonValue,
          ...(h.jenis && !scr.jenisTerdeteksi ? { jenisTerdeteksi: h.jenis } : {}),
        },
      });
    });
    const kuat = saran.filter((u) => u.arah === "MENDUKUNG" && u.tingkat !== "RENDAH").length;
    // Jejak audit TANPA isi BAP: hanya metadata pemanggilan
    await catatAudit({
      aksi: "AI_SCREENING", penggunaId: opsi.olehId, objekJenis: "Dokumen", objekId: dok.id,
      detail: { mode: h.mode, model: h.model, disamarkan: h.disamarkan, samaran: h.jumlahSamaran, pemakaian: h.pemakaian, durasiMs: Date.now() - mulai, mendukung: kuat, membantah: saran.filter((u) => u.arah === "MEMBANTAH").length, kutipanDibuang: h.unsur.reduce((a, u) => a + u.kutipanDibuang, 0) },
    });
    if (kuat > 0 && !opsi.olehId) await beritahu(versiId, kuat, unsur.length, "AI");
    return h;
  } catch (e) {
    const pesan = e instanceof GalatAi ? e.message : "Analisis AI gagal";
    if (!(e instanceof GalatAi)) console.error("analisis AI", versiId, e);
    await db.screeningBap.update({ where: { id: scr.id }, data: { statusAi: "GAGAL", catatanAi: pesan, aiSelesaiPada: new Date() } });
    await catatAudit({ aksi: "AI_SCREENING_GAGAL", penggunaId: opsi.olehId, objekJenis: "Dokumen", objekId: dok.id, detail: { mode, pesan, durasiMs: Date.now() - mulai } });
    // Hasil kamus tetap berlaku → tetap beri tahu pengunggah
    if (!opsi.olehId) {
      const kuat = await db.saranScreening.count({ where: { screeningId: scr.id, status: "SARAN", arah: "MENDUKUNG", tingkat: { in: ["TINGGI", "SEDANG"] } } });
      if (kuat > 0) await beritahu(versiId, kuat, unsur.length, "kamus");
    }
    return null;
  }
}

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatScreening("Anda tidak berwenang mengubah berkas perkara ini");
  }
}

/** Screening ulang versi terbaru (mis. setelah pasal/unsur perkara berubah). */
export async function screeningUlang(p: Pengguna, dokumenId: string) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId }, include: { versi: { orderBy: { versi: "desc" }, take: 1 } } });
  if (!dok) throw new GalatScreening("Dokumen tidak ditemukan");
  await wajibUbah(p, dok.perkaraId, "screening ulang BAP");
  const v = dok.versi[0];
  if (!v || v.statusOcr !== "SELESAI") throw new GalatScreening("Teks OCR versi terbaru belum tersedia");
  const h = await screeningVersi(v.id, p.id);
  if (!h) throw new GalatScreening("Dokumen ini tidak dikenali sebagai BAP (jenis bukan BAP dan teks tidak memuat “Berita Acara Pemeriksaan”)");
  return h;
}

/** Terima saran → tautkan BAP ke unsur di matriks (B-03) dengan kutipan & halaman sebagai keterangan. */
export async function terimaSaran(p: Pengguna, saranId: string) {
  const s = await db.saranScreening.findUnique({ where: { id: saranId }, include: { dokumen: { include: { jenis: true } }, screening: true } });
  if (!s) throw new GalatScreening("Saran tidak ditemukan");
  await wajibUbah(p, s.perkaraId, "terima saran screening");
  if (s.status !== "SARAN") throw new GalatScreening("Saran ini sudah diputuskan");
  if (s.arah !== "MENDUKUNG") throw new GalatScreening("Keterangan yang membantah unsur tidak bisa ditautkan sebagai alat bukti — tandai sudah ditinjau");
  const kutipan = (s.kutipan as unknown as Kutipan[])[0];
  const jenis = s.dokumen.jenis.alatBukti ?? (s.screening.jenisTerdeteksi ? ALAT_BUKTI_BAP[s.screening.jenisTerdeteksi] : undefined) ?? "KETERANGAN_SAKSI";
  await tautkanBukti(p, s.perkaraId, {
    unsurId: s.unsurId, dokumenId: s.dokumenId, jenis,
    halaman: kutipan?.halaman ? String(kutipan.halaman) : "",
    keterangan: kutipan ? `Screening BAP${s.sumber === "AI" ? " (AI)" : ""}: “${kutipan.teks.slice(0, 230)}”` : "Screening BAP",
  });
  await db.saranScreening.update({ where: { id: saranId }, data: { status: "DITERIMA", diputuskanOlehId: p.id, diputuskanPada: new Date() } });
  await catatAudit({ aksi: "SCREENING_DITERIMA", penggunaId: p.id, objekJenis: "Dokumen", objekId: s.dokumenId, detail: { unsurId: s.unsurId, tingkat: s.tingkat, skor: s.skor, sumber: s.sumber } });
}

/** Terima semua saran kuat (tinggi & sedang) sekaligus. */
export async function terimaSemua(p: Pengguna, dokumenId: string) {
  const daftar = await db.saranScreening.findMany({ where: { dokumenId, status: "SARAN", arah: "MENDUKUNG", tingkat: { in: ["TINGGI", "SEDANG"] } } });
  for (const s of daftar) await terimaSaran(p, s.id);
  return daftar.length;
}

export async function tolakSaran(p: Pengguna, saranId: string) {
  const s = await db.saranScreening.findUnique({ where: { id: saranId } });
  if (!s) throw new GalatScreening("Saran tidak ditemukan");
  await wajibUbah(p, s.perkaraId, "tolak saran screening");
  if (s.status !== "SARAN") throw new GalatScreening("Saran ini sudah diputuskan");
  await db.saranScreening.update({ where: { id: saranId }, data: { status: "DITOLAK", diputuskanOlehId: p.id, diputuskanPada: new Date() } });
  await catatAudit({ aksi: "SCREENING_DITOLAK", penggunaId: p.id, objekJenis: "Dokumen", objekId: s.dokumenId, detail: { unsurId: s.unsurId, tingkat: s.tingkat, skor: s.skor } });
}

/** Data panel screening + dampak ke goal: unsur terbukti sekarang vs bila saran diterima, dan kekurangan yang tersisa. */
export async function ringkasanScreening(dokumenId: string) {
  const dok = await db.dokumen.findUnique({ where: { id: dokumenId }, include: { perkara: true, jenis: true, versi: { orderBy: { versi: "desc" }, take: 1 } } });
  if (!dok) return null;
  const scr = await db.screeningBap.findFirst({ where: { dokumenId }, orderBy: { dibuatPada: "desc" }, include: { versi: true } });
  if (!scr) return { dok, scr: null } as const;
  const [saran, matriks, jenisDok, pihak] = await Promise.all([
    db.saranScreening.findMany({ where: { dokumenId }, orderBy: [{ skor: "desc" }] }),
    hitungMatriks(dok.perkaraId),
    scr.jenisTerdeteksi ? db.jenisDokumen.findUnique({ where: { kode: scr.jenisTerdeteksi } }) : null,
    scr.pihakId ? db.pihak.findUnique({ where: { id: scr.pihakId } }) : null,
  ]);
  const infoUnsur = new Map(matriks.pasal.flatMap((p) => p.unsur.map((u) => [u.id, { teks: u.teks, pasal: p.label, jumlah: u.jumlah, dariDokIni: u.bukti.some((b) => b.dokumenId === dokumenId && b.dokumen.status === "AKTIF") }] as const)));
  const butir = saran.flatMap((s) => {
    const u = infoUnsur.get(s.unsurId);
    if (!u) return []; // unsur sudah tidak diterapkan (pasal berubah)
    const sesudah = s.status === "SARAN" && s.arah === "MENDUKUNG" && !u.dariDokIni ? u.jumlah + 1 : u.jumlah;
    return [{ ...s, kutipan: s.kutipan as unknown as Kutipan[], unsurTeks: u.teks, pasal: u.pasal, sebelum: u.jumlah, sesudah, jadiTerbukti: u.jumlah < MIN_ALAT_BUKTI && sesudah >= MIN_ALAT_BUKTI }];
  });
  const aktif = butir.filter((b) => b.status === "SARAN" && b.arah === "MENDUKUNG" && b.tingkat !== "RENDAH");
  const tambahan = new Set(aktif.filter((b) => b.jadiTerbukti).map((b) => b.unsurId)).size;
  const disaran = new Set(butir.filter((b) => b.status !== "DITOLAK" && b.arah === "MENDUKUNG").map((b) => b.unsurId));
  const pertanyaan = (scr.pertanyaanLanjutan as { unsurId: string; pertanyaan: string }[] | null) ?? [];
  const kurang = matriks.pasal.flatMap((p) => p.unsur.filter((u) => u.jumlah < MIN_ALAT_BUKTI && !disaran.has(u.id)).map((u) => ({ id: u.id, teks: u.teks, pasal: p.label, kurang: MIN_ALAT_BUKTI - u.jumlah, pertanyaan: pertanyaan.filter((q) => q.unsurId === u.id).map((q) => q.pertanyaan) })));
  return {
    dok, scr, jenisDok, pihak, butir,
    goal: { targetP21: dok.perkara.targetP21, status: dok.perkara.status, total: matriks.total, terbukti: matriks.terbukti, sesudah: matriks.terbukti + tambahan },
    kurang,
    usang: scr.versiId !== dok.versi[0]?.id,
  } as const;
}
