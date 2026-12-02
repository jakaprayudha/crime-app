/**
 * Ahli (fase 11): A-01 direktori (RM-07 favorit per room), A-02 templat pertanyaan per bidang, A-03 alur & tenggat per tahap,
 * A-04 portal Ahli (hanya bahan yang dikirim, setiap akses diaudit), A-05 jawaban → unsur (matriks) & kronologis.
 *
 * Alur PRD: 1 identifikasi (RTLS) → 2 pilih Ahli (konflik kepentingan) → 3 pertanyaan tertaut unsur → 4 persetujuan atasan
 * (Kasubdit bila berbiaya) → 5 surat + bahan → 6 Ahli memeriksa → 7 BAP Ahli → 8 RTLS ditutup otomatis.
 */
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Ahli, Pengguna, StatusPermintaanAhli } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { hashNik } from "../nik";
import { simpanBerkas, bacaBerkas, ukuranMaksByte } from "../penyimpanan";
import { deteksiJenis, namaFileAman } from "../dokumen/deteksi";
import { sinkronEntriPenanganan, hitungKeyakinan } from "../kronologis/layanan";
import { unsurDiterapkan } from "../berkas/matriks";
import { penerimaSah, verifikasiHash } from "../barang-bukti/layanan";
import { atasanDari, kirimNotifikasi } from "../notifikasi";
import { buatTindakan, isoTanggal, sisaHari, tambahHari, tanggalWib } from "../rtls/layanan";
import { fmtTanggal } from "../hukum/tanggal";

export class GalatAhli extends Error {}

export const LABEL_STATUS_AHLI: Record<StatusPermintaanAhli, string> = {
  MENUNGGU_PERSETUJUAN: "Menunggu persetujuan atasan", DISETUJUI: "Disetujui — surat belum dikirim", DIMINTA: "Diminta (menunggu Ahli menerima)",
  DITERIMA_AHLI: "Diterima Ahli", PEMERIKSAAN_BAHAN: "Pemeriksaan bahan", PEMERIKSAAN_AHLI: "Pemeriksaan Ahli (dijadwalkan)", BAP_SELESAI: "BAP Ahli selesai",
  DITOLAK: "Ditolak atasan", DIBATALKAN: "Dibatalkan",
};
export const STATUS_AKTIF: StatusPermintaanAhli[] = ["MENUNGGU_PERSETUJUAN", "DISETUJUI", "DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"];
const STATUS_PORTAL: StatusPermintaanAhli[] = ["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI", "BAP_SELESAI"];
/** Tenggat per tahap (hari sejak surat dikirim, kumulatif). Dapat diatur lewat env. */
export const HARI_TAHAP = {
  terima: Number(process.env.AHLI_HARI_TERIMA ?? 3),
  bahan: Number(process.env.AHLI_HARI_BAHAN ?? 17),
  pemeriksaan: Number(process.env.AHLI_HARI_PEMERIKSAAN ?? 24),
  bap: Number(process.env.AHLI_HARI_BAP ?? 31),
};
/** Tenggat yang sedang berjalan untuk tiap status. */
export function tenggatAktif(x: { status: StatusPermintaanAhli; tenggatTerima: Date | null; tenggatBahan: Date | null; tenggatPemeriksaan: Date | null; tenggatBap: Date | null }) {
  return ({ DIMINTA: ["menerima permintaan", x.tenggatTerima], DITERIMA_AHLI: ["memeriksa bahan", x.tenggatBahan], PEMERIKSAAN_BAHAN: ["pemeriksaan Ahli", x.tenggatPemeriksaan], PEMERIKSAAN_AHLI: ["BAP Ahli", x.tenggatBap] } as Record<string, [string, Date | null]>)[x.status] ?? null;
}

// ───────────── Hak ─────────────

export const PERAN_DIREKTORI = ["MINDIK", "PENGELOLA_ATURAN"] as const;

export async function hakAhli(p: Pengguna, perkaraId: string) {
  const perkara = p.peran !== "AHLI" ? await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] } }) : null;
  if (!perkara) return { perkara: null, ubah: false, setujui: false, surat: false };
  const ubah = await bolehUbahPerkara(p, perkara);
  return { perkara, ubah, setujui: ["KANIT", "KASUBDIT", "DIREKTUR"].includes(p.peran), surat: ubah || (p.peran === "MINDIK" && !!perkara.unitId) };
}

async function wajib(p: Pengguna, perkaraId: string, jenis: "ubah" | "surat", aksi: string) {
  const h = await hakAhli(p, perkaraId);
  if (!h[jenis]) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatAhli("Anda tidak berwenang atas permintaan Ahli perkara ini");
  }
  return h.perkara!;
}

async function ambil(id: string) {
  const x = await db.permintaanAhli.findUnique({ where: { id }, include: { perkara: true, ahli: true, pertanyaan: { orderBy: { nomor: "asc" }, include: { unsur: true } }, bahan: true } });
  if (!x) throw new GalatAhli("Permintaan Ahli tidak ditemukan");
  return x;
}

async function ubahStatus(id: string, dari: StatusPermintaanAhli[], ke: StatusPermintaanAhli, olehId: string | null, catatan?: string, data: object = {}) {
  const r = await db.permintaanAhli.updateMany({ where: { id, status: { in: dari } }, data: { status: ke, ...data } });
  if (!r.count) throw new GalatAhli("Status permintaan sudah berubah — muat ulang halaman");
  await db.riwayatPermintaanAhli.create({ data: { permintaanId: id, status: ke, olehId, catatan: catatan ?? null } });
}

// ───────────── A-01 Direktori ─────────────

export function statusSertifikasi(a: Pick<Ahli, "berlakuSampai" | "sertifikasi">, kini = new Date()) {
  if (!a.berlakuSampai) return { berlaku: true, teks: a.sertifikasi ? "tanpa masa berlaku" : "tidak dicatat" };
  const s = sisaHari(a.berlakuSampai, kini);
  return { berlaku: s >= 0, teks: s < 0 ? `kedaluwarsa ${fmtTanggal(a.berlakuSampai)}` : s <= 60 ? `berakhir ${fmtTanggal(a.berlakuSampai)}` : `berlaku s.d. ${fmtTanggal(a.berlakuSampai)}` };
}

const skemaAhli = z.object({
  nama: z.string().trim().min(3, "Nama Ahli wajib diisi"),
  bidang: z.array(z.string()).min(1, "Pilih minimal satu bidang"),
  instansi: z.string().trim().min(2, "Instansi wajib diisi"),
  sertifikasi: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(300).optional()),
  berlakuSampai: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(tanggalWib).optional()),
  kontak: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(200).optional()),
  nik: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().regex(/^\d{16}$/, "NIK harus 16 digit").optional()),
  konflik: z.array(z.string().trim().min(2)).default([]),
});

export async function simpanAhli(p: Pengguna, input: unknown, id?: string) {
  if (!(PERAN_DIREKTORI as readonly string[]).includes(p.peran)) throw new GalatAhli("Direktori Ahli dikelola Mindik / tim hukum");
  const r = skemaAhli.safeParse(input);
  if (!r.success) throw new GalatAhli(r.error.issues[0].message);
  const m = r.data;
  const bidangSah = new Set((await db.bidangAhli.findMany()).map((b) => b.kode));
  if (m.bidang.some((b) => !bidangSah.has(b))) throw new GalatAhli("Bidang tidak dikenal");
  const data = { nama: m.nama, bidang: m.bidang, instansi: m.instansi, sertifikasi: m.sertifikasi ?? null, berlakuSampai: m.berlakuSampai ?? null, kontak: m.kontak ?? null, konflik: m.konflik, ...(m.nik ? { nikHash: hashNik(m.nik) } : {}) };
  const a = id ? await db.ahli.update({ where: { id }, data }) : await db.ahli.create({ data: { ...data, dibuatOlehId: p.id } });
  await catatAudit({ aksi: id ? "AHLI_DIUBAH" : "AHLI_DITAMBAH", penggunaId: p.id, objekJenis: "Ahli", objekId: a.id, detail: { nama: m.nama, bidang: m.bidang } });
  return a;
}

/** Membuat akun portal (peran AHLI). Kata sandi awal ditampilkan sekali; 2FA wajib saat login pertama. */
export async function buatAkunPortal(p: Pengguna, ahliId: string) {
  if (!(PERAN_DIREKTORI as readonly string[]).includes(p.peran)) throw new GalatAhli("Akun portal dibuat Mindik / tim hukum");
  const a = await db.ahli.findUnique({ where: { id: ahliId } });
  if (!a) throw new GalatAhli("Ahli tidak ditemukan");
  if (a.penggunaId) throw new GalatAhli("Ahli ini sudah memiliki akun portal");
  const nrp = `ahli-${randomBytes(3).toString("hex")}`;
  const sandi = randomBytes(9).toString("base64url") + "#1a";
  const u = await db.pengguna.create({ data: { nrp, nama: a.nama, jabatan: `Ahli ${a.instansi}`, peran: "AHLI", sumber: "MANUAL", kataSandiHash: await bcrypt.hash(sandi, 12) } });
  await db.ahli.update({ where: { id: ahliId }, data: { penggunaId: u.id } });
  await catatAudit({ aksi: "AKUN_AHLI_DIBUAT", penggunaId: p.id, objekJenis: "Ahli", objekId: ahliId, detail: { nrp } });
  return { nrp, sandi };
}

export async function alihFavorit(p: Pengguna, ahliId: string) {
  if (!p.roomId) throw new GalatAhli("Anda belum tergabung di room");
  const ada = await db.ahliFavorit.findUnique({ where: { roomId_ahliId: { roomId: p.roomId, ahliId } } });
  if (ada) await db.ahliFavorit.delete({ where: { roomId_ahliId: { roomId: p.roomId, ahliId } } });
  else await db.ahliFavorit.create({ data: { roomId: p.roomId, ahliId } });
  await catatAudit({ aksi: ada ? "AHLI_FAVORIT_DIHAPUS" : "AHLI_FAVORIT_DITAMBAH", penggunaId: p.id, objekJenis: "Ahli", objekId: ahliId, detail: { roomId: p.roomId } });
  return !ada;
}

// ───────────── Langkah 2: konflik kepentingan & saran ─────────────

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export async function periksaKonflik(a: Pick<Ahli, "nama" | "nikHash" | "instansi" | "konflik">, perkaraId: string) {
  const pihak = await db.pihak.findMany({ where: { perkaraId } });
  const masalah: string[] = [];
  for (const x of pihak) {
    const n = normal(x.nama);
    if (a.nikHash && x.nikHash === a.nikHash) masalah.push(`NIK Ahli sama dengan pihak (${x.peran.toLowerCase()})`);
    else if (n === normal(a.nama)) masalah.push(`Nama Ahli sama dengan pihak (${x.peran.toLowerCase()})`);
    if (x.jenis === "KORPORASI" && n && normal(a.instansi).includes(n)) masalah.push(`Instansi Ahli adalah pihak korporasi (${x.peran.toLowerCase()})`);
    if (a.konflik.some((k) => normal(k) && (n.includes(normal(k)) || normal(k).includes(n)))) masalah.push(`Ahli menyatakan konflik dengan pihak (${x.peran.toLowerCase()})`);
  }
  return [...new Set(masalah)];
}

/** Saran bidang dari UU pasal yang disangkakan (label "saran"; keputusan tetap penyidik). */
export async function saranBidang(perkaraId: string) {
  const uu = new Set((await db.perkaraPasal.findMany({ where: { perkaraId }, include: { pasalVersi: { include: { pasal: true } } } })).map((x) => x.pasalVersi.pasal.uuKode));
  return (await db.bidangAhli.findMany({ orderBy: { urutan: "asc" } })).filter((b) => b.uuTerkait.some((u) => uu.has(u)));
}

// ───────────── Langkah 1–4: permintaan & persetujuan ─────────────

const skemaPermintaan = z.object({
  ahliId: z.string().min(1, "Pilih Ahli"),
  bidangKode: z.string().min(1, "Pilih bidang"),
  alasan: z.string().trim().min(20, "Uraikan alasan permintaan (min. 20 karakter)").max(3000),
  biaya: z.preprocess((v) => (v === "" || v == null ? undefined : String(v).replace(/\D/g, "")), z.string().regex(/^\d+$/).transform((s) => BigInt(s)).optional()),
  tindakanRtlsId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().optional()),
  pertanyaan: z.array(z.object({ teks: z.string().trim().min(10, "Setiap pertanyaan minimal 10 karakter").max(2000), unsurIds: z.array(z.string()) })).min(1, "Tulis minimal satu pertanyaan"),
});

export async function buatPermintaan(p: Pengguna, perkaraId: string, input: unknown, kini = new Date()) {
  const perkara = await wajib(p, perkaraId, "ubah", "buat permintaan Ahli");
  const r = skemaPermintaan.safeParse(input);
  if (!r.success) throw new GalatAhli(r.error.issues[0].message);
  const m = r.data;
  const ahli = await db.ahli.findUnique({ where: { id: m.ahliId } });
  if (!ahli || !ahli.aktif) throw new GalatAhli("Ahli tidak ditemukan di direktori");
  if (!ahli.bidang.includes(m.bidangKode)) throw new GalatAhli("Ahli tidak terdaftar pada bidang tersebut");
  const bidang = await db.bidangAhli.findUniqueOrThrow({ where: { kode: m.bidangKode } });
  if (!statusSertifikasi(ahli, kini).berlaku) throw new GalatAhli(`Sertifikasi Ahli ${statusSertifikasi(ahli, kini).teks} — pilih Ahli lain atau perbarui direktori`);
  const konflik = await periksaKonflik(ahli, perkaraId);
  if (konflik.length) {
    await catatAudit({ aksi: "AHLI_KONFLIK_TERDETEKSI", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { ahliId: ahli.id, konflik } });
    throw new GalatAhli(`Konflik kepentingan: ${konflik.join("; ")}`);
  }
  const sah = new Set((await unsurDiterapkan(perkaraId)).flatMap((g) => g.unsur.map((u) => u.id)));
  m.pertanyaan.forEach((q, i) => {
    if (!q.unsurIds.length) throw new GalatAhli(`Pertanyaan ${i + 1} belum ditautkan ke unsur pasal (US-04)`);
    if (q.unsurIds.some((u) => !sah.has(u))) throw new GalatAhli(`Pertanyaan ${i + 1}: unsur harus dari pasal yang diterapkan`);
  });
  // Langkah 1: tautkan ke tindakan RTLS (dibuat otomatis bila belum ada)
  let tindakanId = m.tindakanRtlsId;
  if (tindakanId) {
    if (!(await db.tindakanRtls.findFirst({ where: { id: tindakanId, perkaraId, status: { not: "SELESAI" } } }))) throw new GalatAhli("Tindakan RTLS tidak ditemukan atau sudah selesai");
  } else {
    let tenggat = tambahHari(kini, HARI_TAHAP.bap + 3);
    if (perkara.targetP21 && tenggat > perkara.targetP21) tenggat = perkara.targetP21;
    const t = await buatTindakan(p, perkaraId, { tindakan: `Minta keterangan Ahli ${bidang.nama}: ${ahli.nama}`, sumber: "MATRIKS_UNSUR", unsurIds: [...new Set(m.pertanyaan.flatMap((q) => q.unsurIds))], pjId: p.id, tenggat: isoTanggal(tenggat) });
    tindakanId = t.id;
  }
  const x = await db.$transaction(async (tx) => {
    const nomor = ((await tx.permintaanAhli.aggregate({ where: { perkaraId }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    return tx.permintaanAhli.create({
      data: {
        perkaraId, nomor, ahliId: ahli.id, bidangKode: bidang.kode, alasan: m.alasan, biaya: m.biaya ?? null, tindakanRtlsId: tindakanId, dibuatOlehId: p.id,
        pertanyaan: { create: m.pertanyaan.map((q, i) => ({ nomor: i + 1, teks: q.teks, unsur: { create: [...new Set(q.unsurIds)].map((unsurId) => ({ unsurId })) } })) },
        riwayat: { create: { status: "MENUNGGU_PERSETUJUAN", olehId: p.id } },
      },
    });
  });
  await catatAudit({ aksi: "AHLI_DIMINTA", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { permintaanId: x.id, nomor: x.nomor, ahliId: ahli.id, bidang: bidang.kode, pertanyaan: m.pertanyaan.length, biaya: m.biaya?.toString() ?? null, tindakanRtlsId: tindakanId } });
  const penyetuju = m.biaya && m.biaya > BigInt(0) ? await penyetujuBerbiaya(perkaraId) : (await atasanDari(p)).map((a) => a.id);
  await kirimNotifikasi(penyetuju, { jenis: "AHLI_PERSETUJUAN", judul: `Persetujuan permintaan Ahli #${x.nomor} — ${perkara.nomorLp}`, isi: `${bidang.nama}${m.biaya ? `, biaya Rp${Number(m.biaya).toLocaleString("id-ID")}` : ""}. Diajukan ${p.nama}.`, tautan: `/perkara/${perkaraId}/ahli/${x.id}` });
  return x;
}

async function penyetujuBerbiaya(perkaraId: string) {
  const p = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { unit: true } });
  if (!p.unit?.indukId) return [];
  return (await db.pengguna.findMany({ where: { roomId: p.unit.indukId, peran: "KASUBDIT", aktif: true } })).map((u) => u.id);
}

/** Langkah 4: Kanit menyetujui; bila berbiaya wajib Kasubdit/Direktur. Pembuat tidak boleh menyetujui sendiri. */
export async function putuskanPermintaan(p: Pengguna, id: string, setuju: boolean, catatan: string) {
  const x = await ambil(id);
  const h = await hakAhli(p, x.perkaraId);
  if (!h.perkara || !h.setujui) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { aksi: "setujui permintaan Ahli" } });
    throw new GalatAhli("Hanya atasan (Kanit/Kasubdit/Direktur) yang dapat memutuskan");
  }
  if (x.biaya && x.biaya > BigInt(0) && p.peran === "KANIT") throw new GalatAhli("Permintaan berbiaya wajib disetujui Kasubdit/Direktur");
  if (x.dibuatOlehId === p.id) throw new GalatAhli("Pengaju tidak dapat menyetujui sendiri");
  if (!setuju && catatan.trim().length < 10) throw new GalatAhli("Alasan penolakan wajib (min. 10 karakter)");
  await ubahStatus(id, ["MENUNGGU_PERSETUJUAN"], setuju ? "DISETUJUI" : "DITOLAK", p.id, catatan.trim() || undefined, { diputuskanOlehId: p.id, catatanKeputusan: catatan.trim() || null });
  // Tindakan RTLS yang dibuat untuk permintaan ini mengikuti keputusan yang sama
  if (x.tindakanRtlsId) {
    const t = await db.tindakanRtls.updateMany({ where: { id: x.tindakanRtlsId, persetujuan: "MENUNGGU", dibuatOlehId: { not: p.id } }, data: { persetujuan: setuju ? "DISETUJUI" : "DITOLAK", diputuskanOlehId: p.id, diputuskanPada: new Date(), catatanPersetujuan: `Mengikuti keputusan permintaan Ahli #${x.nomor}` } });
    if (t.count) await catatAudit({ aksi: setuju ? "RTLS_DISETUJUI" : "RTLS_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { tindakanId: x.tindakanRtlsId, sumber: "permintaan Ahli" } });
  }
  await catatAudit({ aksi: setuju ? "AHLI_DISETUJUI" : "AHLI_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id, catatan } });
  const mindik = setuju ? await penerimaSah(x.perkaraId, "GUDANG") : []; // Mindik direktorat menyiapkan surat
  await kirimNotifikasi([x.dibuatOlehId, ...mindik.map((u) => u.id)], { jenis: "AHLI_KEPUTUSAN", judul: `Permintaan Ahli #${x.nomor} ${setuju ? "disetujui" : "ditolak"} — ${x.perkara.nomorLp}`, isi: setuju ? "Siapkan surat permintaan dan bahan untuk Ahli." : catatan, tautan: `/perkara/${x.perkaraId}/ahli/${id}` });
}

// ───────────── Langkah 5: surat & bahan ─────────────

export async function kirimSurat(p: Pengguna, id: string, input: { nomorSurat: string; dokumenSuratId: string }, kini = new Date()) {
  const x = await ambil(id);
  await wajib(p, x.perkaraId, "surat", "kirim surat permintaan Ahli");
  if (x.status !== "DISETUJUI") throw new GalatAhli("Surat hanya dikirim setelah permintaan disetujui");
  if ((input.nomorSurat ?? "").trim().length < 3) throw new GalatAhli("Nomor surat wajib diisi");
  if (!(await db.dokumen.findFirst({ where: { id: input.dokumenSuratId, perkaraId: x.perkaraId, status: "AKTIF", jenisKode: "SURAT_PERMINTAAN_AHLI" } }))) throw new GalatAhli("Pilih dokumen surat permintaan keterangan Ahli yang sudah diunggah");
  if (!x.bahan.length) throw new GalatAhli("Tambahkan minimal satu bahan untuk diperiksa Ahli");
  await ubahStatus(id, ["DISETUJUI"], "DIMINTA", p.id, `Surat ${input.nomorSurat.trim()}`, {
    nomorSurat: input.nomorSurat.trim(), dokumenSuratId: input.dokumenSuratId,
    tenggatTerima: tambahHari(kini, HARI_TAHAP.terima), tenggatBahan: tambahHari(kini, HARI_TAHAP.bahan), tenggatPemeriksaan: tambahHari(kini, HARI_TAHAP.pemeriksaan), tenggatBap: tambahHari(kini, HARI_TAHAP.bap),
  });
  await catatAudit({ aksi: "AHLI_SURAT_DIKIRIM", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id, nomorSurat: input.nomorSurat, bahan: x.bahan.length } });
  await kirimNotifikasi([x.ahli.penggunaId], { jenis: "AHLI_PERMINTAAN_MASUK", judul: `Permintaan keterangan Ahli — ${x.perkara.nomorLp}`, isi: `Surat ${input.nomorSurat.trim()}. Mohon diterima paling lambat ${fmtTanggal(tambahHari(kini, HARI_TAHAP.terima))}.`, tautan: `/portal-ahli/${id}` });
  return { portal: !!x.ahli.penggunaId };
}

export async function tambahBahan(p: Pengguna, id: string, input: { dokumenId?: string; barangBuktiId?: string }) {
  const x = await ambil(id);
  await wajib(p, x.perkaraId, "ubah", "tambah bahan Ahli");
  if (!["DISETUJUI", "DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status)) throw new GalatAhli("Bahan hanya dapat dikirim setelah permintaan disetujui dan sebelum BAP selesai");
  if (!input.dokumenId === !input.barangBuktiId) throw new GalatAhli("Pilih satu dokumen atau satu barang bukti");
  let hashDiperiksa: string | null = null;
  if (input.dokumenId) {
    if (!(await db.dokumen.findFirst({ where: { id: input.dokumenId, perkaraId: x.perkaraId, status: "AKTIF" } }))) throw new GalatAhli("Dokumen harus dokumen aktif di berkas perkara ini");
    if (x.bahan.some((b) => b.dokumenId === input.dokumenId)) throw new GalatAhli("Dokumen sudah menjadi bahan");
  } else {
    const bb = await db.barangBukti.findFirst({ where: { id: input.barangBuktiId, perkaraId: x.perkaraId }, include: { kategori: true } });
    if (!bb) throw new GalatAhli("Barang bukti tidak ditemukan di perkara ini");
    if (x.bahan.some((b) => b.barangBuktiId === bb.id)) throw new GalatAhli("Barang bukti sudah menjadi bahan");
    if (bb.kategori.elektronik) {
      const v = await verifikasiHash(bb, p.id, `dikirim ke Ahli (permintaan #${x.nomor})`);
      if (v.hasil === "TIDAK_COCOK") throw new GalatAhli("Hash salinan forensik TIDAK COCOK — bahan tidak dapat dikirim");
      hashDiperiksa = v.hasil;
    }
  }
  const b = await db.bahanAhli.create({ data: { permintaanId: id, dokumenId: input.dokumenId ?? null, barangBuktiId: input.barangBuktiId ?? null, hashDiperiksa, olehId: p.id } });
  await catatAudit({ aksi: "AHLI_BAHAN_DITAMBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id, ...input, hashDiperiksa } });
  return b;
}

export async function jadwalkan(p: Pengguna, id: string, waktu: string) {
  const x = await ambil(id);
  await wajib(p, x.perkaraId, "ubah", "jadwalkan pemeriksaan Ahli");
  const d = new Date(waktu.length === 16 ? waktu + ":00+07:00" : waktu);
  if (isNaN(d.getTime())) throw new GalatAhli("Waktu pemeriksaan tidak valid");
  await ubahStatus(id, ["DITERIMA_AHLI", "PEMERIKSAAN_BAHAN"], "PEMERIKSAAN_AHLI", p.id, `Dijadwalkan ${d.toISOString()}`, { jadwalPemeriksaan: d });
  await catatAudit({ aksi: "AHLI_DIJADWALKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id, jadwal: d.toISOString() } });
  await kirimNotifikasi([x.ahli.penggunaId], { jenis: "AHLI_JADWAL", judul: `Jadwal pemeriksaan Ahli — ${x.perkara.nomorLp}`, isi: d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "full", timeStyle: "short" }) + " WIB", tautan: `/portal-ahli/${id}` });
}

export async function batalkan(p: Pengguna, id: string, alasan: string) {
  const x = await ambil(id);
  await wajib(p, x.perkaraId, "ubah", "batalkan permintaan Ahli");
  if (alasan.trim().length < 10) throw new GalatAhli("Alasan pembatalan wajib (min. 10 karakter)");
  await ubahStatus(id, STATUS_AKTIF, "DIBATALKAN", p.id, alasan.trim());
  await catatAudit({ aksi: "AHLI_DIBATALKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id, alasan } });
  await kirimNotifikasi([x.ahli.penggunaId], { jenis: "AHLI_DIBATALKAN", judul: `Permintaan keterangan Ahli dibatalkan — ${x.perkara.nomorLp}`, isi: "Akses bahan ditutup.", tautan: "/portal-ahli" });
}

// ───────────── Langkah 6–7: portal Ahli (A-04) ─────────────

/** Permintaan yang boleh diakses Ahli: miliknya, sudah dikirim, belum dibatalkan. */
export async function permintaanPortal(p: Pengguna, id: string) {
  if (p.peran !== "AHLI") return null;
  const x = await db.permintaanAhli.findFirst({ where: { id, ahli: { penggunaId: p.id }, status: { in: STATUS_PORTAL } }, include: { perkara: true, ahli: true, pertanyaan: { orderBy: { nomor: "asc" }, include: { unsur: { include: { unsur: true } } } }, bahan: true } });
  await catatAudit({ aksi: x ? "PORTAL_AHLI_DIBUKA" : "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "PermintaanAhli", objekId: id });
  return x;
}

async function wajibPortal(p: Pengguna, id: string) {
  const x = await permintaanPortal(p, id);
  if (!x) throw new GalatAhli("Permintaan tidak ditemukan");
  return x;
}

export async function ahliTerima(p: Pengguna, id: string) {
  const x = await wajibPortal(p, id);
  await ubahStatus(id, ["DIMINTA"], "DITERIMA_AHLI", p.id);
  await catatAudit({ aksi: "AHLI_MENERIMA", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id } });
  await kirimNotifikasi([x.dibuatOlehId], { jenis: "AHLI_STATUS", judul: `Ahli menerima permintaan #${x.nomor} — ${x.perkara.nomorLp}`, isi: x.ahli.nama, tautan: `/perkara/${x.perkaraId}/ahli/${id}` });
}

export async function ahliMulaiPeriksa(p: Pengguna, id: string) {
  const x = await wajibPortal(p, id);
  await ubahStatus(id, ["DITERIMA_AHLI"], "PEMERIKSAAN_BAHAN", p.id);
  await catatAudit({ aksi: "AHLI_PERIKSA_BAHAN", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: id } });
}

export async function ahliJawab(p: Pengguna, pertanyaanId: string, jawaban: string) {
  const q = await db.pertanyaanAhli.findUnique({ where: { id: pertanyaanId } });
  if (!q) throw new GalatAhli("Pertanyaan tidak ditemukan");
  const x = await wajibPortal(p, q.permintaanId);
  if (!["DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status)) throw new GalatAhli("Jawaban hanya dapat diisi selama pemeriksaan");
  if (jawaban.trim().length < 10) throw new GalatAhli("Jawaban minimal 10 karakter");
  await db.pertanyaanAhli.update({ where: { id: pertanyaanId }, data: { jawaban: jawaban.trim() } });
  await catatAudit({ aksi: "AHLI_MENJAWAB", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { permintaanId: x.id, pertanyaan: q.nomor } });
}

/** Ahli mengunggah BAP Ahli/laporan → dokumen BAP_AHLI di berkas (U miliknya) → selesaikan. */
export async function ahliUnggahBap(p: Pengguna, id: string, berkas: { nama: string; isi: Buffer }, pernyataan: boolean) {
  const x = await wajibPortal(p, id);
  if (x.status !== "PEMERIKSAAN_AHLI" && x.status !== "PEMERIKSAAN_BAHAN") throw new GalatAhli("BAP diunggah setelah pemeriksaan bahan dimulai");
  if (x.pertanyaan.some((q) => !q.jawaban)) throw new GalatAhli("Jawab semua pertanyaan sebelum mengunggah BAP");
  if (!pernyataan) throw new GalatAhli("Centang pernyataan bahwa keterangan diberikan dengan sebenarnya");
  const jenis = deteksiJenis(berkas.isi, berkas.nama);
  if (!jenis || jenis.mime !== "application/pdf") throw new GalatAhli("BAP Ahli harus berupa PDF");
  if (berkas.isi.length > ukuranMaksByte()) throw new GalatAhli("Ukuran file melebihi batas");
  const s = await simpanBerkas(berkas.isi);
  const dok = await db.dokumen.create({
    data: {
      perkaraId: x.perkaraId, jenisKode: "BAP_AHLI", judul: `BAP Ahli ${x.ahli.nama}`, tanggalDokumen: tanggalWib(isoTanggal(new Date())), sumberTanggal: "MANUAL", dibuatOlehId: p.id,
      versi: { create: { versi: 1, kunciPenyimpanan: s.kunci, sha256: s.sha256, ukuran: s.ukuran, mime: jenis.mime, namaFile: namaFileAman(berkas.nama, "pdf"), statusOcr: "MENUNGGU", diunggahOlehId: p.id } },
    },
    include: { versi: true },
  });
  await catatAudit({ aksi: "DOKUMEN_DIUNGGAH", penggunaId: p.id, objekJenis: "Dokumen", objekId: dok.id, detail: { perkaraId: x.perkaraId, jenis: "BAP_AHLI", versi: 1, sha256: s.sha256, via: "portal Ahli" } });
  await sinkronEntriPenanganan(dok.id, p.id);
  await selesaikanBap(p, id, dok.id, "Keterangan diberikan dengan sebenarnya berdasarkan keahlian (pernyataan di portal)");
  return { dokumenId: dok.id, versiId: dok.versi[0].id };
}

/** Untuk Ahli tanpa akun portal: penyidik menautkan BAP Ahli yang sudah diunggah di berkas. */
export async function tautkanBapPenyidik(p: Pengguna, id: string, dokumenId: string) {
  const x = await ambil(id);
  await wajib(p, x.perkaraId, "ubah", "tautkan BAP Ahli");
  if (!["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status)) throw new GalatAhli("BAP hanya dapat ditautkan setelah surat dikirim");
  if (!(await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId: x.perkaraId, status: "AKTIF", jenisKode: "BAP_AHLI" } }))) throw new GalatAhli("Pilih dokumen BAP Ahli aktif di berkas");
  await selesaikanBap(p, id, dokumenId, "Ditautkan penyidik");
}

/** Langkah 7–8 + A-05: unsur di matriks didukung BAP Ahli (keterangan ahli); tindakan RTLS selesai otomatis dengan bukti. */
async function selesaikanBap(p: Pengguna, id: string, dokumenId: string, pernyataan: string) {
  const x = await ambil(id);
  await ubahStatus(id, ["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"], "BAP_SELESAI", p.id, pernyataan, { bapDokumenId: dokumenId, pernyataanAhli: pernyataan });
  const unsur = [...new Set(x.pertanyaan.flatMap((q) => q.unsur.map((u) => u.unsurId)))];
  for (const unsurId of unsur) {
    const nomor = x.pertanyaan.filter((q) => q.unsur.some((u) => u.unsurId === unsurId)).map((q) => q.nomor).join(", ");
    await db.buktiUnsur.upsert({
      where: { perkaraId_unsurId_dokumenId: { perkaraId: x.perkaraId, unsurId, dokumenId } }, update: {},
      create: { perkaraId: x.perkaraId, unsurId, dokumenId, jenis: "KETERANGAN_AHLI", keterangan: `Jawaban Ahli no. ${nomor}`, olehId: p.id },
    });
  }
  await catatAudit({ aksi: "MATRIKS_BUKTI_DITAUTKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { sumber: "BAP Ahli", permintaanId: id, dokumenId, unsur: unsur.length } });
  if (x.tindakanRtlsId) {
    const t = await db.tindakanRtls.findUnique({ where: { id: x.tindakanRtlsId } });
    if (t && t.persetujuan === "DISETUJUI" && t.status !== "SELESAI") {
      await db.buktiTindakan.upsert({ where: { tindakanId_dokumenId: { tindakanId: t.id, dokumenId } }, update: {}, create: { tindakanId: t.id, dokumenId, olehId: p.id } });
      await db.tindakanRtls.update({ where: { id: t.id }, data: { status: "SELESAI", selesaiPada: new Date(), catatanStatus: `Selesai otomatis: BAP Ahli permintaan #${x.nomor} tertaut ke unsur` } });
      await catatAudit({ aksi: "RTLS_STATUS", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { tindakanId: t.id, nomor: t.nomor, dari: t.status, ke: "SELESAI", otomatis: "BAP Ahli", bukti: 1 } });
    }
  }
  await kirimNotifikasi([x.dibuatOlehId], { jenis: "AHLI_BAP_SELESAI", judul: `BAP Ahli selesai — permintaan #${x.nomor} ${x.perkara.nomorLp}`, isi: `${x.ahli.nama}. Unsur di matriks dan tindakan RTLS diperbarui; periksa apakah kronologis perlu disesuaikan.`, tautan: `/perkara/${x.perkaraId}/ahli/${id}` });
}

/** A-05: jawaban Ahli menjadi sumber entri kronologis (mis. perkiraan waktu kematian). */
export async function tautkanJawabanKeEntri(p: Pengguna, pertanyaanId: string, entriId: string) {
  const q = await db.pertanyaanAhli.findUnique({ where: { id: pertanyaanId }, include: { permintaan: true } });
  if (!q) throw new GalatAhli("Pertanyaan tidak ditemukan");
  await wajib(p, q.permintaan.perkaraId, "ubah", "tautkan jawaban Ahli ke kronologis");
  if (q.permintaan.status !== "BAP_SELESAI" || !q.permintaan.bapDokumenId || !q.jawaban) throw new GalatAhli("Jawaban hanya dapat ditautkan setelah BAP Ahli selesai");
  const e = await db.entriKronologis.findFirst({ where: { id: entriId, perkaraId: q.permintaan.perkaraId } });
  if (!e) throw new GalatAhli("Entri kronologis tidak ditemukan");
  if (!(await db.sumberEntri.findFirst({ where: { entriId, dokumenId: q.permintaan.bapDokumenId } })))
    await db.sumberEntri.create({ data: { entriId, dokumenId: q.permintaan.bapDokumenId, kutipan: `Jawaban Ahli no. ${q.nomor}: ${q.jawaban}`.slice(0, 500) } });
  await db.pertanyaanAhli.update({ where: { id: pertanyaanId }, data: { entriId } });
  const k = await hitungKeyakinan(entriId);
  await catatAudit({ aksi: "AHLI_JAWABAN_KE_KRONOLOGIS", penggunaId: p.id, objekJenis: "Perkara", objekId: q.permintaan.perkaraId, detail: { pertanyaanId, entriId, keyakinan: k } });
  return k;
}

/** Bahan untuk diunduh Ahli: hanya bahan permintaannya; hash diperiksa. */
export async function bahanUntukAhli(p: Pengguna, bahanId: string) {
  const b = await db.bahanAhli.findUnique({ where: { id: bahanId } });
  if (!b) return null;
  const x = await permintaanPortal(p, b.permintaanId);
  if (!x || x.status === "BAP_SELESAI") return null;
  if (b.dokumenId) {
    const v = await db.dokumenVersi.findFirst({ where: { dokumenId: b.dokumenId, dokumen: { status: "AKTIF" } }, orderBy: { versi: "desc" } });
    if (!v) return null;
    const isi = await bacaBerkas(v.kunciPenyimpanan, v.sha256);
    await catatAudit({ aksi: "AHLI_AKSES_BAHAN", penggunaId: p.id, objekJenis: "Dokumen", objekId: b.dokumenId, detail: { permintaanId: x.id, sha256: v.sha256 } });
    return { isi, nama: v.namaFile, mime: v.mime, sha256: v.sha256 };
  }
  const bb = await db.barangBukti.findUnique({ where: { id: b.barangBuktiId! } });
  if (!bb?.salinanKunci) return null;
  const v = await verifikasiHash(bb, p.id, "dibuka Ahli di portal");
  if (!v.isi) throw new GalatAhli("Hash salinan forensik tidak cocok — bahan tidak disajikan");
  await catatAudit({ aksi: "AHLI_AKSES_BAHAN", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bb.id, detail: { permintaanId: x.id, sha256: bb.salinanSha256 } });
  return { isi: v.isi, nama: bb.salinanNama ?? "salinan.bin", mime: "application/octet-stream", sha256: bb.salinanSha256! };
}

// ───────────── Peringatan tenggat tahap (R-04) ─────────────

export async function pindaiAhli(kini = new Date()) {
  const daftar = await db.permintaanAhli.findMany({ where: { status: { in: ["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"] } }, include: { perkara: true, ahli: true } });
  let n = 0;
  for (const x of daftar) {
    const t = tenggatAktif(x);
    if (!t?.[1]) continue;
    const s = sisaHari(t[1], kini);
    const ambang = s < 0 ? "LEWAT" : [1, 3, 7].find((a) => s <= a)?.toString();
    if (!ambang) continue;
    const pembuat = await db.pengguna.findUnique({ where: { id: x.dibuatOlehId } });
    n += await kirimNotifikasi([x.ahli.penggunaId, x.dibuatOlehId, ...(pembuat ? (await atasanDari(pembuat)).map((a) => a.id) : [])], {
      jenis: "AHLI_TENGGAT", judul: `${ambang === "LEWAT" ? "Lewat tenggat" : `H-${ambang}`}: ${t[0]} — permintaan Ahli #${x.nomor} ${x.perkara.nomorLp}`,
      isi: `Tenggat ${fmtTanggal(t[1])}.`, tautan: `/perkara/${x.perkaraId}/ahli/${x.id}`, kunci: `ahli:${x.id}:${x.status}:${ambang}`,
    });
  }
  return n;
}
