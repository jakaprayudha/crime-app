/**
 * Hak para pihak (fase 13): HK-01 pemberitahuan hak (ditandatangani), HK-02 advokat, HK-03 rekaman, HK-04 juru bahasa/pendamping,
 * HK-05 pemberitahuan keluarga, HK-06 penanda rentan, HK-07 LPSK & restitusi, HK-08 pendampingan anak & diversi; US-08 laporan kepatuhan.
 * Daftar hak & angka (diversi < 7 tahun, 7/30 hari) sementara — dikonfirmasi tim hukum.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Pengguna, Pihak, Prisma, SesiPemeriksaan } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, jalurRoom, teksJalur, wherePerkara } from "../akses";
import { usiaPada } from "../hukum/tanggal";
import { simpanBerkas } from "../penyimpanan";
import { deteksiMedia, namaFileAman } from "../dokumen/deteksi";
import { atasanDari, kirimNotifikasi } from "../notifikasi";
import { hariWib, tanggalWib } from "../rtls/layanan";

export class GalatHak extends Error {}

type DaftarHak = Record<string, { kode: string; teks: string }[]>;
let cacheHak: DaftarHak | null = null;
export function daftarHak(peran: string) {
  cacheHak ??= JSON.parse(readFileSync(path.join(process.cwd(), "data/hukum/hak-pihak.json"), "utf8")) as DaftarHak;
  return cacheHak[peran] ?? cacheHak.SAKSI;
}

export const JENIS_PENDAMPING = {
  JURU_BAHASA: "Juru bahasa", PENERJEMAH_ISYARAT: "Penerjemah bahasa isyarat", PENDAMPING_DISABILITAS: "Pendamping disabilitas",
  ORANG_TUA: "Orang tua / wali", BAPAS: "Pembimbing kemasyarakatan (Bapas)", PENDAMPING_KORBAN: "Pendamping korban / pekerja sosial",
} as const;
export const BATAS_DIVERSI_BULAN = 84; // SPPA Pasal 7: ancaman di bawah 7 tahun
export const HARI_MULAI_DIVERSI = 7, HARI_SELESAI_DIVERSI = 30;
const REKAMAN_MAKS = () => Number(process.env.REKAMAN_MAKS_MB ?? 25) * 1048576;

// ───────────── Hak akses ─────────────

export async function hakHak(p: Pengguna, perkaraId: string) {
  const perkara = ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"].includes(p.peran) ? await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] } }) : null;
  return { perkara, ubah: !!perkara && (await bolehUbahPerkara(p, perkara)) };
}

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const h = await hakHak(p, perkaraId);
  if (!h.ubah) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatHak("Anda tidak berwenang atas pemeriksaan perkara ini");
  }
  return h.perkara!;
}

async function ambilSesi(id: string) {
  const s = await db.sesiPemeriksaan.findUnique({ where: { id }, include: { pihak: true, perkara: true } });
  if (!s) throw new GalatHak("Sesi pemeriksaan tidak ditemukan");
  return s;
}

async function dokumenSah(perkaraId: string, dokumenId: string | undefined | null, jenis: string[], pihakId?: string) {
  if (!dokumenId) return null;
  const d = await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId, status: "AKTIF", jenisKode: { in: jenis } } });
  if (!d) throw new GalatHak(`Dokumen harus berjenis ${jenis.join(" / ")} di berkas ini`);
  if (pihakId && d.pihakId && d.pihakId !== pihakId) throw new GalatHak("Dokumen ditujukan kepada pihak lain");
  return d;
}

// ───────────── Kepatuhan per sesi (murni) ─────────────

export type Temuan = { kode: string; teks: string; warna: "merah" | "kuning" };
type P = Pick<Pihak, "peran" | "tanggalLahir" | "disabilitas" | "jenis"> & { bahasaDipakai: string | null };
type Pendamping = { jenis: string; nama: string; instansi?: string };

export function kepatuhanSesi(s: Pick<SesiPemeriksaan, "status" | "jadwal" | "hakDiberitahukan" | "hakDokumenId" | "advokatNama" | "advokatHadir" | "penolakanDokumenId" | "rekamanSha256" | "pendamping">, pihak: P): Temuan[] {
  const t: Temuan[] = [];
  const pd = (s.pendamping as Pendamping[]) ?? [];
  const ada = (j: string) => pd.some((x) => x.jenis === j);
  const anak = !!pihak.tanggalLahir && usiaPada(pihak.tanggalLahir, s.jadwal) < 18;
  const wajib = daftarHak(pihak.peran).map((h) => h.kode);
  if (!s.hakDokumenId || wajib.some((k) => !s.hakDiberitahukan.includes(k))) t.push({ kode: "HAK", teks: "Pemberitahuan hak belum lengkap / belum ditandatangani", warna: "merah" });
  if (pihak.peran === "TERSANGKA" && !(s.advokatNama && s.advokatHadir) && !s.penolakanDokumenId) t.push({ kode: "ADVOKAT", teks: "Tersangka diperiksa tanpa advokat (tanpa surat penolakan)", warna: "merah" });
  if (s.status === "SELESAI" && !s.rekamanSha256) t.push({ kode: "REKAMAN", teks: "Pemeriksaan tanpa rekaman audio-video", warna: pihak.peran === "TERSANGKA" || anak ? "merah" : "kuning" });
  if (pihak.bahasaDipakai && !ada("JURU_BAHASA")) t.push({ kode: "JURU_BAHASA", teks: `Tanpa juru bahasa (${pihak.bahasaDipakai})`, warna: "merah" });
  if (pihak.disabilitas && !ada("PENDAMPING_DISABILITAS") && !ada("PENERJEMAH_ISYARAT")) t.push({ kode: "DISABILITAS", teks: "Penyandang disabilitas tanpa pendamping/penerjemah isyarat", warna: "merah" });
  if (anak && pihak.peran === "TERSANGKA" && (!ada("BAPAS") || !ada("ORANG_TUA"))) t.push({ kode: "ANAK", teks: "Anak berkonflik dengan hukum tanpa pendampingan Bapas dan orang tua", warna: "merah" });
  if (anak && pihak.peran !== "TERSANGKA" && !ada("ORANG_TUA") && !ada("PENDAMPING_KORBAN")) t.push({ kode: "ANAK", teks: "Anak diperiksa tanpa orang tua/pendamping", warna: "merah" });
  return t;
}

// ───────────── HK-04/HK-06: profil pihak ─────────────

export async function aturPihak(p: Pengguna, pihakId: string, input: { bahasaDipakai?: string; rentanManual?: boolean }) {
  const x = await db.pihak.findUnique({ where: { id: pihakId } });
  if (!x) throw new GalatHak("Pihak tidak ditemukan");
  await wajibUbah(p, x.perkaraId, "profil hak pihak");
  const bahasa = input.bahasaDipakai?.trim() || null;
  await db.pihak.update({ where: { id: pihakId }, data: { bahasaDipakai: bahasa && !/^(indonesia|bahasa indonesia)$/i.test(bahasa) ? bahasa : null, rentanManual: !!input.rentanManual } });
  await catatAudit({ aksi: "PIHAK_HAK_DIATUR", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { pihakId, bahasa, rentanManual: !!input.rentanManual } });
}

// ───────────── Sesi pemeriksaan ─────────────

const skemaJadwal = z.object({
  pihakId: z.string().min(1, "Pilih pihak"),
  jadwal: z.string().min(1, "Jadwal wajib diisi").transform((s) => new Date(s.length === 16 ? s + ":00+07:00" : s)),
  lokasi: z.string().trim().min(3, "Lokasi wajib diisi"),
  advokatNama: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().optional()),
  advokatNomor: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().optional()),
});

export async function jadwalkanSesi(p: Pengguna, perkaraId: string, input: unknown) {
  await wajibUbah(p, perkaraId, "jadwalkan pemeriksaan");
  const r = skemaJadwal.safeParse(input);
  if (!r.success) throw new GalatHak(r.error.issues[0].message);
  const m = r.data;
  if (isNaN(m.jadwal.getTime())) throw new GalatHak("Jadwal tidak valid");
  const pihak = await db.pihak.findFirst({ where: { id: m.pihakId, perkaraId, jenis: "ORANG" } });
  if (!pihak) throw new GalatHak("Pemeriksaan hanya untuk pihak orang di perkara ini");
  const s = await db.$transaction(async (tx) => {
    const nomor = ((await tx.sesiPemeriksaan.aggregate({ where: { perkaraId }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    return tx.sesiPemeriksaan.create({ data: { perkaraId, pihakId: pihak.id, nomor, jadwal: m.jadwal, lokasi: m.lokasi, pemeriksaId: p.id, advokatNama: m.advokatNama ?? null, advokatNomor: m.advokatNomor ?? null, dibuatOlehId: p.id } });
  });
  const peringatan = kepatuhanSesi({ ...s, advokatHadir: !!m.advokatNama }, pihak).filter((t) => t.kode !== "HAK" && t.kode !== "REKAMAN").map((t) => t.teks);
  await catatAudit({ aksi: "SESI_DIJADWALKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { sesiId: s.id, pihakId: pihak.id, jadwal: m.jadwal.toISOString(), peringatan } });
  if (peringatan.length) await kirimNotifikasi((await atasanDari(p)).map((a) => a.id), { jenis: "HAK_PERINGATAN", judul: `Peringatan hak pihak: pemeriksaan #${s.nomor}`, isi: peringatan.join("; "), tautan: `/perkara/${perkaraId}/hak/${s.id}` });
  return { sesi: s, peringatan };
}

export async function catatHak(p: Pengguna, sesiId: string, kode: string[], hakDokumenId: string) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "pemberitahuan hak");
  const sah = new Set(daftarHak(s.pihak.peran).map((h) => h.kode));
  if (kode.some((k) => !sah.has(k))) throw new GalatHak("Kode hak tidak dikenal untuk peran pihak ini");
  await dokumenSah(s.perkaraId, hakDokumenId, ["PEMBERITAHUAN_HAK"], s.pihakId);
  if (!hakDokumenId) throw new GalatHak("Unggah dan pilih berita acara pemberitahuan hak yang ditandatangani pihak");
  await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { hakDiberitahukan: [...new Set(kode)], hakDokumenId } });
  await catatAudit({ aksi: "HAK_DIBERITAHUKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, kode, hakDokumenId } });
}

export async function catatAdvokat(p: Pengguna, sesiId: string, input: { nama?: string; nomor?: string; hadir: boolean; penolakanDokumenId?: string }) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "advokat");
  if (input.hadir && (!input.nama?.trim() || !input.nomor?.trim())) throw new GalatHak("Nama dan nomor induk advokat wajib diisi");
  await dokumenSah(s.perkaraId, input.penolakanDokumenId, ["PENOLAKAN_ADVOKAT"], s.pihakId);
  await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { advokatNama: input.nama?.trim() || null, advokatNomor: input.nomor?.trim() || null, advokatHadir: input.hadir, penolakanDokumenId: input.penolakanDokumenId || null } });
  await catatAudit({ aksi: "ADVOKAT_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, ...input } });
}

export async function catatPendamping(p: Pengguna, sesiId: string, daftar: Pendamping[]) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "pendamping");
  for (const x of daftar) {
    if (!(x.jenis in JENIS_PENDAMPING)) throw new GalatHak("Jenis pendamping tidak dikenal");
    if ((x.nama ?? "").trim().length < 3) throw new GalatHak("Nama pendamping wajib diisi");
  }
  const bersih = daftar.map((x) => ({ jenis: x.jenis, nama: x.nama.trim(), instansi: x.instansi?.trim() || undefined }));
  await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { pendamping: bersih as Prisma.InputJsonValue } });
  await catatAudit({ aksi: "PENDAMPING_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, pendamping: bersih.map((x) => x.jenis) } });
}

/** HK-03: rekaman diunggah (≤ REKAMAN_MAKS_MB) atau dicatat hash + lokasi media bila lebih besar. */
export async function catatRekaman(p: Pengguna, sesiId: string, input: { berkas?: { nama: string; isi: Buffer } | null; sha256?: string; lokasi?: string }) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "rekaman pemeriksaan");
  if (s.rekamanSha256) throw new GalatHak("Rekaman sesi ini sudah tercatat dan tidak dapat diganti");
  if (input.berkas?.isi.length) {
    const jenis = deteksiMedia(input.berkas.isi);
    if (!jenis) throw new GalatHak("File bukan rekaman audio/video yang dikenali (MP4, WebM, M4A, MP3, WAV, OGG)");
    if (input.berkas.isi.length > REKAMAN_MAKS()) throw new GalatHak("Rekaman melebihi batas unggah — simpan di media terpisah dan catat SHA-256 + lokasinya");
    const r = await simpanBerkas(input.berkas.isi);
    await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { rekamanKunci: r.kunci, rekamanSha256: r.sha256, rekamanNama: namaFileAman(input.berkas.nama, jenis.ekstensi), rekamanMime: jenis.mime, rekamanUkuran: BigInt(r.ukuran) } });
  } else {
    const h = (input.sha256 ?? "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) throw new GalatHak("Unggah rekaman, atau isi SHA-256 (64 heksadesimal) dan lokasi media penyimpanan");
    if ((input.lokasi ?? "").trim().length < 5) throw new GalatHak("Lokasi media penyimpanan rekaman wajib diisi");
    await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { rekamanSha256: h, rekamanLokasi: input.lokasi!.trim() } });
  }
  await catatAudit({ aksi: "REKAMAN_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, diSistem: !!input.berkas?.isi.length } });
}

/** Sesi selesai: wajib BAP pihak yang sama + pemberitahuan hak bertanda tangan (HK-01). Temuan lain dicatat untuk laporan kepatuhan. */
export async function selesaikanSesi(p: Pengguna, sesiId: string, bapDokumenId: string) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "selesaikan pemeriksaan");
  if (s.status !== "DIJADWALKAN") throw new GalatHak("Sesi sudah selesai/batal");
  await dokumenSah(s.perkaraId, bapDokumenId, s.pihak.peran === "TERSANGKA" ? ["BAP_TERSANGKA"] : ["BAP_SAKSI"], s.pihakId);
  if (!bapDokumenId) throw new GalatHak("Pilih BAP sesi ini");
  const temuan = kepatuhanSesi({ ...s, status: "SELESAI" }, s.pihak);
  if (temuan.some((t) => t.kode === "HAK")) throw new GalatHak("Lengkapi pemberitahuan hak yang ditandatangani pihak sebelum menyelesaikan pemeriksaan (HK-01)");
  await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { status: "SELESAI", bapDokumenId, selesaiPada: new Date() } });
  await catatAudit({ aksi: "SESI_SELESAI", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, bapDokumenId, temuan: temuan.map((t) => t.kode) } });
  const merah = temuan.filter((t) => t.warna === "merah");
  if (merah.length) {
    const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
    await kirimNotifikasi([...(await atasanDari(p)).map((a) => a.id), ...wassidik.map((w) => w.id)], { jenis: "HAK_PELANGGARAN", judul: `Temuan kepatuhan hak — pemeriksaan #${s.nomor} ${s.perkara.nomorLp}`, isi: merah.map((t) => t.teks).join("; "), tautan: `/perkara/${s.perkaraId}/hak/${sesiId}` });
  }
  return temuan;
}

export async function batalSesi(p: Pengguna, sesiId: string, alasan: string) {
  const s = await ambilSesi(sesiId);
  await wajibUbah(p, s.perkaraId, "batal pemeriksaan");
  if (s.status !== "DIJADWALKAN") throw new GalatHak("Hanya sesi terjadwal yang dapat dibatalkan");
  if (alasan.trim().length < 5) throw new GalatHak("Alasan wajib diisi");
  await db.sesiPemeriksaan.update({ where: { id: sesiId }, data: { status: "BATAL", catatan: alasan.trim() } });
  await catatAudit({ aksi: "SESI_DIBATALKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: s.perkaraId, detail: { sesiId, alasan } });
}

// ───────────── HK-05 pemberitahuan keluarga ─────────────

export async function catatPemberitahuanKeluarga(p: Pengguna, tahananId: string, input: { waktu: string; cara: string; penerima: string; hubungan: string; dokumenId?: string }) {
  const t = await db.tahanan.findUnique({ where: { id: tahananId } });
  if (!t) throw new GalatHak("Tahanan tidak ditemukan");
  await wajibUbah(p, t.perkaraId, "pemberitahuan keluarga");
  if (!["LANGSUNG", "TELEPON", "PESAN", "SURAT"].includes(input.cara)) throw new GalatHak("Cara pemberitahuan tidak dikenal");
  if ((input.penerima ?? "").trim().length < 3 || (input.hubungan ?? "").trim().length < 3) throw new GalatHak("Penerima dan hubungan keluarga wajib diisi");
  const w = new Date(input.waktu.length === 16 ? input.waktu + ":00+07:00" : input.waktu);
  if (isNaN(w.getTime()) || w.getTime() > Date.now() + 10 * 60_000) throw new GalatHak("Waktu pemberitahuan tidak valid");
  await dokumenSah(t.perkaraId, input.dokumenId, ["PEMBERITAHUAN_KELUARGA"], t.pihakId);
  await db.pemberitahuanKeluarga.create({ data: { tahananId, waktu: w, cara: input.cara, penerima: input.penerima.trim(), hubungan: input.hubungan.trim(), dokumenId: input.dokumenId || null, olehId: p.id } });
  await catatAudit({ aksi: "KELUARGA_DIBERITAHU", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, cara: input.cara, waktu: w.toISOString() } });
}

/** Pemberitahuan keluarga paling lambat 24 jam sejak penangkapan/penahanan pertama (angka sementara). */
export function kepatuhanKeluarga(t: { tahap: { mulai: Date }[]; pemberitahuan: { waktu: Date }[] }, kini = new Date()): Temuan | null {
  const awal = t.tahap[0]?.mulai;
  if (!awal) return null;
  const pertama = [...t.pemberitahuan].sort((a, b) => +a.waktu - +b.waktu)[0];
  if (!pertama) return kini.getTime() - awal.getTime() > 24 * 3600_000 ? { kode: "KELUARGA", teks: "Keluarga belum diberitahu (> 24 jam)", warna: "merah" } : { kode: "KELUARGA", teks: "Keluarga belum diberitahu", warna: "kuning" };
  return pertama.waktu.getTime() - awal.getTime() > 24 * 3600_000 ? { kode: "KELUARGA", teks: "Pemberitahuan keluarga terlambat (> 24 jam)", warna: "kuning" } : null;
}

// ───────────── HK-07 LPSK & restitusi ─────────────

export async function aturPerlindungan(p: Pengguna, pihakId: string, input: { rujukLpskPada?: string; nomorSuratLpsk?: string; statusLpsk?: string; restitusiDiajukan?: boolean; nilaiRestitusi?: string; catatan?: string }) {
  const x = await db.pihak.findUnique({ where: { id: pihakId } });
  if (!x) throw new GalatHak("Pihak tidak ditemukan");
  await wajibUbah(p, x.perkaraId, "perlindungan korban");
  if (!["KORBAN", "SAKSI", "PELAPOR"].includes(x.peran)) throw new GalatHak("Perlindungan LPSK/restitusi untuk korban, saksi, atau pelapor");
  if (input.statusLpsk && !["DIAJUKAN", "DITERIMA", "DITOLAK"].includes(input.statusLpsk)) throw new GalatHak("Status LPSK tidak dikenal");
  if (input.restitusiDiajukan && x.peran !== "KORBAN") throw new GalatHak("Restitusi hanya untuk korban");
  const nilai = input.nilaiRestitusi?.replace(/\D/g, "");
  const data = {
    rujukLpskPada: input.rujukLpskPada ? tanggalWib(input.rujukLpskPada) : null, nomorSuratLpsk: input.nomorSuratLpsk?.trim() || null, statusLpsk: input.statusLpsk || null,
    restitusiDiajukan: !!input.restitusiDiajukan, nilaiRestitusi: nilai ? BigInt(nilai) : null, catatan: input.catatan?.trim() || null, olehId: p.id,
  };
  await db.perlindunganKorban.upsert({ where: { pihakId }, update: data, create: { pihakId, ...data } });
  await catatAudit({ aksi: "PERLINDUNGAN_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { pihakId, statusLpsk: data.statusLpsk, restitusi: data.restitusiDiajukan } });
}

// ───────────── HK-08 diversi ─────────────

/** Diversi wajib bila anak & ancaman pidana penjara maksimum pasal yang diterapkan < 7 tahun & bukan pengulangan (SPPA Pasal 7). */
export async function evaluasiDiversi(pihakId: string) {
  const x = await db.pihak.findUniqueOrThrow({ where: { id: pihakId }, include: { perkara: { include: { pasal: { include: { pasalVersi: true } } } } } });
  const anak = x.peran === "TERSANGKA" && !!x.tanggalLahir && usiaPada(x.tanggalLahir, x.perkara.tempusMulai) < 18;
  if (!anak) return { anak: false, wajibMenurutAncaman: false, maksBulan: null as number | null };
  const maks = Math.max(0, ...x.perkara.pasal.map((p) => (p.pasalVersi.pidanaMati || p.pasalVersi.seumurHidup ? 9999 : p.pasalVersi.penjaraMaksBulan ?? 0)));
  return { anak, wajibMenurutAncaman: maks < BATAS_DIVERSI_BULAN, maksBulan: maks };
}

export async function aturDiversi(p: Pengguna, pihakId: string, input: { pengulangan?: boolean; dimulaiPada?: string; hasil?: string; selesaiPada?: string; dokumenId?: string; catatan?: string }) {
  const x = await db.pihak.findUnique({ where: { id: pihakId } });
  if (!x) throw new GalatHak("Pihak tidak ditemukan");
  const perkara = await wajibUbah(p, x.perkaraId, "diversi");
  const ev = await evaluasiDiversi(pihakId);
  if (!ev.anak) throw new GalatHak("Diversi hanya untuk anak berkonflik dengan hukum");
  const wajib = ev.wajibMenurutAncaman && !input.pengulangan;
  if (input.hasil && !["BERHASIL", "GAGAL"].includes(input.hasil)) throw new GalatHak("Hasil diversi tidak dikenal");
  if (input.hasil && !input.dokumenId) throw new GalatHak("Lampirkan berita acara/kesepakatan diversi");
  await dokumenSah(perkara.id, input.dokumenId, ["BA_DIVERSI"], pihakId);
  const data = {
    wajib, alasanTidakWajib: wajib ? null : input.pengulangan ? "Pengulangan tindak pidana" : `Ancaman maksimum ${ev.maksBulan} bulan (≥ 7 tahun)`,
    dimulaiPada: input.dimulaiPada ? tanggalWib(input.dimulaiPada) : null, hasil: input.hasil || null, selesaiPada: input.selesaiPada ? tanggalWib(input.selesaiPada) : null,
    dokumenId: input.dokumenId || null, catatan: input.catatan?.trim() || null, olehId: p.id,
  };
  await db.diversi.upsert({ where: { pihakId }, update: data, create: { perkaraId: perkara.id, pihakId, ...data } });
  await catatAudit({ aksi: "DIVERSI_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkara.id, detail: { pihakId, wajib, hasil: data.hasil } });
}

/** Kepatuhan diversi: wajib dimulai ≤ 7 hari sejak penyidikan dimulai (perkara dibuat) dan selesai ≤ 30 hari. */
export function kepatuhanDiversi(d: { wajib: boolean; dimulaiPada: Date | null; hasil: string | null; selesaiPada: Date | null } | null, mulaiPenyidikan: Date, kini = new Date()): Temuan | null {
  if (!d) return { kode: "DIVERSI", teks: "Kewajiban diversi anak belum dievaluasi", warna: "merah" };
  if (!d.wajib) return null;
  if (!d.dimulaiPada) return hariWib(kini) - hariWib(mulaiPenyidikan) > HARI_MULAI_DIVERSI ? { kode: "DIVERSI", teks: `Diversi wajib belum diupayakan (> ${HARI_MULAI_DIVERSI} hari)`, warna: "merah" } : { kode: "DIVERSI", teks: "Diversi wajib belum dimulai", warna: "kuning" };
  if (hariWib(d.dimulaiPada) - hariWib(mulaiPenyidikan) > HARI_MULAI_DIVERSI) return { kode: "DIVERSI", teks: "Diversi dimulai lewat 7 hari", warna: "kuning" };
  if (!d.hasil && hariWib(kini) - hariWib(d.dimulaiPada) > HARI_SELESAI_DIVERSI) return { kode: "DIVERSI", teks: "Diversi belum selesai (> 30 hari)", warna: "merah" };
  return null;
}

// ───────────── US-08 laporan kepatuhan ─────────────

export const PERAN_LAPORAN_KEPATUHAN = ["WASSIDIK", "KASUBDIT", "DIREKTUR"] as const;

export async function laporanKepatuhan(p: Pengguna, dari: Date, sampai: Date) {
  if (!(PERAN_LAPORAN_KEPATUHAN as readonly string[]).includes(p.peran)) throw new GalatHak("Laporan kepatuhan untuk Wassidik/Kasubdit/Direktur");
  const where = await wherePerkara(p);
  const sesi = await db.sesiPemeriksaan.findMany({
    where: { status: "SELESAI", selesaiPada: { gte: dari, lt: sampai }, perkara: where },
    include: { pihak: true, perkara: { include: { unit: true } } }, orderBy: { selesaiPada: "asc" },
  });
  const tahanan = await db.tahanan.findMany({ where: { perkara: where, tahap: { some: { mulai: { gte: dari, lt: sampai } } } }, include: { tahap: { orderBy: { urutan: "asc" } }, pemberitahuan: true, perkara: { include: { unit: true } } } });
  const namaRoom = new Map<string, string>();
  for (const x of [...sesi.map((s) => s.perkara), ...tahanan.map((t) => t.perkara)]) if (x.unit && !namaRoom.has(x.unit.id)) namaRoom.set(x.unit.id, teksJalur((await jalurRoom(x.unit)).slice(1)));
  const baris = sesi.map((s) => ({ sesi: s, temuan: kepatuhanSesi(s, s.pihak) }));
  const kelompok = new Map<string, { room: string; pemeriksaan: number; tanpaAdvokat: number; tanpaRekaman: number; pendampingKurang: number; keluarga: number }>();
  const k = (unitId: string | null) => {
    const key = unitId ?? "-";
    if (!kelompok.has(key)) kelompok.set(key, { room: unitId ? namaRoom.get(unitId) ?? key : "Tanpa unit", pemeriksaan: 0, tanpaAdvokat: 0, tanpaRekaman: 0, pendampingKurang: 0, keluarga: 0 });
    return kelompok.get(key)!;
  };
  for (const b of baris) {
    const g = k(b.sesi.perkara.unitId);
    g.pemeriksaan++;
    if (b.temuan.some((t) => t.kode === "ADVOKAT")) g.tanpaAdvokat++;
    if (b.temuan.some((t) => t.kode === "REKAMAN")) g.tanpaRekaman++;
    if (b.temuan.some((t) => ["JURU_BAHASA", "DISABILITAS", "ANAK"].includes(t.kode))) g.pendampingKurang++;
  }
  const keluarga = tahanan.map((t) => ({ tahanan: t, temuan: kepatuhanKeluarga(t) })).filter((x) => x.temuan);
  for (const x of keluarga) k(x.tahanan.perkara.unitId).keluarga++;
  await catatAudit({ aksi: "LAPORAN_KEPATUHAN_HAK", penggunaId: p.id, detail: { dari: dari.toISOString(), sampai: sampai.toISOString(), sesi: sesi.length } });
  return { ringkasan: [...kelompok.values()].sort((a, b) => a.room.localeCompare(b.room)), rincian: baris.filter((b) => b.temuan.some((t) => t.kode !== "HAK")), keluarga };
}
