/**
 * Integrasi eksternal (fase 15). Satu lapisan untuk semua instansi: adapter per mode, log pertukaran data, percobaan ulang,
 * dan pesan masuk yang diverifikasi tanda tangannya lalu DITAHAN sampai diterapkan petugas (data luar tidak mengubah perkara sendiri).
 *
 * Mode per instansi — env INTEGRASI_<INSTANSI>_MODE:
 *   SIMULASI  → balasan tiruan deterministik (pengembangan/pelatihan; ditandai jelas di UI)
 *   HTTP      → POST JSON ke INTEGRASI_<INSTANSI>_URL/<jenis>, Authorization: Bearer INTEGRASI_<INSTANSI>_TOKEN,
 *               X-Tanda-Tangan: HMAC-SHA256(INTEGRASI_<INSTANSI>_RAHASIA, waktu + "." + body)
 *   NONAKTIF  → ditolak dengan pesan "menunggu API & MoU" (bawaan produksi)
 * Spesifikasi API tiap instansi belum ada: format HTTP di sini adalah kontrak generik yang disesuaikan saat MoU/spesifikasi tersedia.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import type { Pengguna, Prisma } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { bukaNik, jenisKelaminDariNik, nikValid, tanggalLahirDariNik } from "../nik";
import { usiaPada } from "../hukum/tanggal";
import { anggotaUnit, kirimNotifikasi } from "../notifikasi";
import { huruf, Penulis } from "../berkas/pdf";
import { unggahDokumen } from "../dokumen/layanan";
import { catatP19, catatP21 } from "../berkas/pengiriman";
import { isoTanggal } from "../rtls/layanan";

export class GalatIntegrasi extends Error {}

export const INSTANSI = {
  INTERNAL: "Aplikasi penyidikan internal", DUKCAPIL: "Dukcapil", BSRE: "BSrE (BSSN)", LABFOR: "Labfor", PPATK: "PPATK",
  KEJAKSAAN: "Kejaksaan", PENGADILAN: "Pengadilan", LPSK: "LPSK", BAPAS: "Pemasyarakatan / Bapas",
} as const;
export type Instansi = keyof typeof INSTANSI;
export type Mode = "SIMULASI" | "HTTP" | "NONAKTIF";

export function modeInstansi(i: Instansi): Mode {
  const m = process.env[`INTEGRASI_${i}_MODE`];
  if (m === "SIMULASI" || m === "HTTP" || m === "NONAKTIF") return m;
  return process.env.NODE_ENV === "production" ? "NONAKTIF" : "SIMULASI";
}
const rahasia = (i: Instansi) => process.env[`INTEGRASI_${i}_RAHASIA`] ?? (modeInstansi(i) === "SIMULASI" ? `simulasi-${i}` : "");
export const tandaTangan = (i: Instansi, waktu: string, body: string) => createHmac("sha256", rahasia(i)).update(`${waktu}.${body}`).digest("hex");

// ───────────── Adapter ─────────────

type Balasan = { referensi: string; data: Record<string, unknown> };

async function kirimHttp(i: Instansi, jenis: string, isi: Record<string, unknown>): Promise<Balasan> {
  const url = process.env[`INTEGRASI_${i}_URL`];
  if (!url || !rahasia(i)) throw new GalatIntegrasi(`Konfigurasi ${INSTANSI[i]} belum lengkap (URL/rahasia)`);
  const body = JSON.stringify(isi), waktu = new Date().toISOString();
  const r = await fetch(`${url.replace(/\/$/, "")}/${jenis.toLowerCase()}`, {
    method: "POST", body, signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", "X-Waktu": waktu, "X-Tanda-Tangan": tandaTangan(i, waktu, body), ...(process.env[`INTEGRASI_${i}_TOKEN`] ? { Authorization: `Bearer ${process.env[`INTEGRASI_${i}_TOKEN`]}` } : {}) },
  });
  if (!r.ok) throw new Error(`${INSTANSI[i]} membalas HTTP ${r.status}`);
  const j = (await r.json()) as Partial<Balasan>;
  return { referensi: String(j.referensi ?? ""), data: (j.data ?? {}) as Record<string, unknown> };
}

/** Balasan tiruan: deterministik dari isi permintaan agar dapat diuji. */
function kirimSimulasi(i: Instansi, jenis: string, isi: Record<string, unknown>): Balasan {
  const referensi = `SIM-${i}-${randomBytes(4).toString("hex").toUpperCase()}`;
  if (i === "DUKCAPIL") {
    const nik = String(isi.nik ?? "");
    if (!nikValid(nik) || nik.endsWith("9999")) return { referensi, data: { ditemukan: false } };
    return { referensi, data: { ditemukan: true, tanggalLahir: isoTanggal(tanggalLahirDariNik(nik)!), jenisKelamin: jenisKelaminDariNik(nik) } };
  }
  if (i === "BSRE") return { referensi, data: { tandaTangan: createHmac("sha256", "simulasi-bsre").update(String(isi.sha256)).digest("hex"), sertifikat: `SIM-CERT-${String(isi.penandatangan)}` } };
  return { referensi, data: { diterima: true } };
}

// ───────────── Pesan keluar ─────────────

async function kirim(p: Pengguna, i: Instansi, jenis: string, perkaraId: string | null, objekId: string | null, isi: Record<string, unknown>, ringkasan: Prisma.InputJsonObject) {
  const mode = modeInstansi(i);
  if (mode === "NONAKTIF") throw new GalatIntegrasi(`Integrasi ${INSTANSI[i]} belum diaktifkan (menunggu spesifikasi API & MoU)`);
  const pesan = await db.pesanIntegrasi.create({ data: { instansi: i, arah: "KELUAR", jenis, mode, perkaraId, objekId, ringkasan, status: "MENUNGGU", olehId: p.id } });
  try {
    const b = mode === "SIMULASI" ? kirimSimulasi(i, jenis, isi) : await kirimHttp(i, jenis, { referensi: pesan.id, ...isi });
    const x = await db.pesanIntegrasi.update({ where: { id: pesan.id }, data: { status: "TERKIRIM", referensiLuar: b.referensi, balasan: b.data as Prisma.InputJsonObject, percobaan: 1 } });
    await catatAudit({ aksi: "INTEGRASI_KELUAR", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId ?? undefined, detail: { pesanId: x.id, instansi: i, jenis, mode, referensi: b.referensi } });
    return { pesan: x, balasan: b };
  } catch (e) {
    // Isi lengkap tidak disimpan (data minimal) → pesan gagal dikirim ulang dari tab Integrasi
    await db.pesanIntegrasi.update({ where: { id: pesan.id }, data: { percobaan: 1, galat: (e as Error).message.slice(0, 300), status: "GAGAL" } });
    await catatAudit({ aksi: "INTEGRASI_GAGAL", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId ?? undefined, detail: { pesanId: pesan.id, instansi: i, jenis, galat: (e as Error).message.slice(0, 200) } });
    throw new GalatIntegrasi(`Pengiriman ke ${INSTANSI[i]} gagal: ${(e as Error).message}. Tercatat di log; kirim ulang setelah koneksi/konfigurasi diperbaiki.`);
  }
}

async function wajibUbah(p: Pengguna, perkaraId: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "integrasi" } });
    throw new GalatIntegrasi("Anda tidak berwenang atas perkara ini");
  }
  return perkara;
}

/** Dukcapil: verifikasi NIK & identitas (tanggal lahir, jenis kelamin). NIK dikirim, tidak dicatat di log. */
export async function verifikasiNik(p: Pengguna, pihakId: string) {
  const x = await db.pihak.findUnique({ where: { id: pihakId } });
  if (!x) throw new GalatIntegrasi("Pihak tidak ditemukan");
  await wajibUbah(p, x.perkaraId);
  const nik = bukaNik(x.nikTerenkripsi);
  if (!nik) throw new GalatIntegrasi("Pihak belum memiliki NIK");
  const { pesan, balasan } = await kirim(p, "DUKCAPIL", "VERIFIKASI_NIK", x.perkaraId, pihakId, { nik, nama: x.nama }, { pihakId, nik: `${nik.slice(0, 4)}••••••••${nik.slice(12)}` });
  const d = balasan.data as { ditemukan: boolean; tanggalLahir?: string; jenisKelamin?: string };
  const cocok = d.ditemukan && (!x.tanggalLahir || isoTanggal(x.tanggalLahir) === d.tanggalLahir) && (!x.jenisKelamin || x.jenisKelamin === d.jenisKelamin);
  const hasil = !d.ditemukan ? "TIDAK_DITEMUKAN" : cocok ? "COCOK" : "TIDAK_COCOK";
  await db.pihak.update({ where: { id: pihakId }, data: { nikVerifikasiPada: new Date(), nikVerifikasiHasil: hasil } });
  return { hasil, pesanId: pesan.id, data: d };
}

/** BSrE: tanda tangan elektronik atas SHA-256 versi terbaru dokumen; memenuhi butir formil "tanda tangan". */
export async function tandaTanganiDokumen(p: Pengguna, dokumenId: string) {
  const d = await db.dokumen.findUnique({ where: { id: dokumenId }, include: { versi: { orderBy: { versi: "desc" }, take: 1 } } });
  if (!d || d.status !== "AKTIF") throw new GalatIntegrasi("Dokumen tidak ditemukan");
  await wajibUbah(p, d.perkaraId);
  const v = d.versi[0];
  if (d.tteSha256 === v.sha256) throw new GalatIntegrasi("Versi ini sudah ditandatangani elektronik");
  const { balasan } = await kirim(p, "BSRE", "TANDA_TANGAN", d.perkaraId, dokumenId, { sha256: v.sha256, penandatangan: p.nrp, namaFile: v.namaFile }, { dokumenId, sha256: v.sha256, versi: v.versi });
  await db.dokumen.update({ where: { id: dokumenId }, data: { tteReferensi: balasan.referensi, ttePada: new Date(), tteOlehId: p.id, tteSha256: v.sha256, ditandatangani: true, formilOlehId: p.id, formilPada: new Date() } });
  await catatAudit({ aksi: "DOKUMEN_TTE", penggunaId: p.id, objekJenis: "Dokumen", objekId: dokumenId, detail: { referensi: balasan.referensi, sha256: v.sha256 } });
  return balasan;
}

type Kiriman = { instansi: Instansi; jenis: string; label: string };
/** Kiriman dokumen/permintaan per instansi (isi ringkas: metadata + SHA-256; berkas dikirim lewat kanal resmi instansi). */
export const KIRIMAN: Kiriman[] = [
  { instansi: "KEJAKSAAN", jenis: "SPDP", label: "Kirim SPDP ke Kejaksaan" },
  { instansi: "KEJAKSAAN", jenis: "BERKAS_TAHAP_I", label: "Kirim berkas Tahap I ke Kejaksaan" },
  { instansi: "KEJAKSAAN", jenis: "TAHAP_II", label: "Kirim pemberitahuan Tahap II" },
  { instansi: "PENGADILAN", jenis: "IZIN_PENYITAAN", label: "Mohon izin/persetujuan penyitaan" },
  { instansi: "PENGADILAN", jenis: "IZIN_PENGGELEDAHAN", label: "Mohon izin penggeledahan" },
  { instansi: "PENGADILAN", jenis: "PERPANJANGAN_PENAHANAN", label: "Mohon perpanjangan penahanan (PN)" },
  { instansi: "LABFOR", jenis: "PERMINTAAN_UJI", label: "Permintaan uji Labfor" },
  { instansi: "PPATK", jenis: "PERMINTAAN_ANALISIS", label: "Permintaan analisis transaksi PPATK" },
  { instansi: "LPSK", jenis: "RUJUKAN_PERLINDUNGAN", label: "Rujukan perlindungan LPSK" },
  { instansi: "BAPAS", jenis: "PERMINTAAN_LITMAS", label: "Permintaan penelitian kemasyarakatan (anak)" },
  { instansi: "BAPAS", jenis: "DATA_TAHANAN", label: "Kirim data tahanan" },
];

export async function kirimKeInstansi(p: Pengguna, perkaraId: string, instansi: Instansi, jenis: string, objekId: string | null) {
  const perkara = await wajibUbah(p, perkaraId);
  if (!KIRIMAN.some((k) => k.instansi === instansi && k.jenis === jenis)) throw new GalatIntegrasi("Jenis kiriman tidak dikenal");
  const dasar = { nomorLp: perkara.nomorLp, judul: perkara.judul, tempus: perkara.tempusMulai.toISOString() };
  let isi: Record<string, unknown> = dasar, ringkasan: Prisma.InputJsonObject = { nomorLp: perkara.nomorLp };
  const dok = async (jenisKode: string[]) => {
    const d = objekId ? await db.dokumen.findFirst({ where: { id: objekId, perkaraId, status: "AKTIF", jenisKode: { in: jenisKode } }, include: { versi: { orderBy: { versi: "desc" }, take: 1 } } }) : null;
    if (!d) throw new GalatIntegrasi(`Pilih dokumen ${jenisKode.join("/")} di berkas`);
    return { dokumenId: d.id, judul: d.judul, nomor: d.nomorSurat, sha256: d.versi[0].sha256, tte: d.tteReferensi };
  };
  if (instansi === "KEJAKSAAN" && jenis === "SPDP") isi = { ...dasar, spdp: await dok(["SPDP"]) };
  else if (instansi === "KEJAKSAAN" && jenis === "BERKAS_TAHAP_I") {
    const k = await db.pengirimanBerkas.findFirst({ where: { id: objekId ?? "-", perkaraId } });
    if (!k) throw new GalatIntegrasi("Pilih pengiriman berkas (Tahap I) yang sudah dicatat");
    isi = { ...dasar, ke: k.ke, sha256: k.sha256, halaman: k.halaman };
  } else if (instansi === "KEJAKSAAN" && jenis === "TAHAP_II") isi = { ...dasar, ba: await dok(["BA_TAHAP_II"]) };
  else if (instansi === "PENGADILAN" && jenis === "IZIN_PENYITAAN") isi = { ...dasar, surat: await dok(["SP_SITA"]) };
  else if (instansi === "PENGADILAN" && jenis === "IZIN_PENGGELEDAHAN") isi = { ...dasar, surat: await dok(["SP_DAH"]) };
  else if (instansi === "PENGADILAN" && jenis === "PERPANJANGAN_PENAHANAN") {
    const a = await db.pengajuanPerpanjangan.findFirst({ where: { id: objekId ?? "-", tahanan: { perkaraId }, ditujukan: "PENGADILAN" } });
    if (!a) throw new GalatIntegrasi("Pilih pengajuan perpanjangan yang ditujukan ke Pengadilan");
    isi = { ...dasar, nomorSurat: a.nomorSurat, kode: a.kode, alasan: a.alasan };
  } else if (instansi === "LABFOR") {
    const bb = await db.barangBukti.findFirst({ where: { id: objekId ?? "-", perkaraId } });
    if (!bb) throw new GalatIntegrasi("Pilih barang bukti");
    isi = { ...dasar, label: bb.label, nama: bb.nama, jumlah: bb.jumlah, hash: bb.hashAkuisisi, algoritma: bb.algoritmaHash };
  } else if (instansi === "PPATK") {
    if (!perkara.indikasiAliranDana) throw new GalatIntegrasi("Permintaan PPATK hanya untuk perkara dengan indikasi aliran dana");
    isi = { ...dasar, nilaiKerugian: perkara.nilaiKerugian?.toString() ?? null };
  } else if (instansi === "LPSK" || (instansi === "BAPAS" && jenis === "PERMINTAAN_LITMAS")) {
    const x = await db.pihak.findFirst({ where: { id: objekId ?? "-", perkaraId } });
    if (!x) throw new GalatIntegrasi("Pilih pihak");
    if (instansi === "LPSK" && !["KORBAN", "SAKSI", "PELAPOR"].includes(x.peran)) throw new GalatIntegrasi("Rujukan LPSK untuk korban/saksi/pelapor");
    if (instansi === "BAPAS" && !(x.peran === "TERSANGKA" && x.tanggalLahir && usiaPada(x.tanggalLahir, perkara.tempusMulai) < 18)) throw new GalatIntegrasi("Litmas Bapas untuk anak berkonflik dengan hukum");
    isi = { ...dasar, pihak: { nama: x.nama, peran: x.peran, tanggalLahir: x.tanggalLahir?.toISOString() ?? null } };
    ringkasan = { nomorLp: perkara.nomorLp, pihakId: x.id, peran: x.peran };
  } else if (instansi === "BAPAS" && jenis === "DATA_TAHANAN") {
    const t = await db.tahanan.findFirst({ where: { id: objekId ?? "-", perkaraId }, include: { tahap: { orderBy: { urutan: "asc" } }, pihak: true } });
    if (!t) throw new GalatIntegrasi("Pilih tahanan");
    isi = { ...dasar, tahanan: { nama: t.pihak.nama, status: t.status, tahap: t.tahap.map((x) => ({ nama: x.nama, mulai: x.mulai, berakhir: x.berakhir, lokasi: x.lokasi })) } };
    ringkasan = { nomorLp: perkara.nomorLp, tahananId: t.id };
  }
  if (instansi !== "LPSK" && instansi !== "BAPAS") ringkasan = isi as Prisma.InputJsonObject; // metadata & hash saja, tanpa data pribadi
  const r = await kirim(p, instansi, jenis, perkaraId, objekId, isi, ringkasan);
  if (instansi === "LPSK" && objekId) await db.perlindunganKorban.upsert({ where: { pihakId: objekId }, update: { statusLpsk: "DIAJUKAN", rujukLpskPada: new Date(), nomorSuratLpsk: r.balasan.referensi, olehId: p.id }, create: { pihakId: objekId, statusLpsk: "DIAJUKAN", rujukLpskPada: new Date(), nomorSuratLpsk: r.balasan.referensi, olehId: p.id } });
  return r;
}

// ───────────── Pesan masuk ─────────────

const JENIS_MASUK: Record<Instansi, string[]> = {
  INTERNAL: ["LAPORAN_POLISI"], DUKCAPIL: [], BSRE: ["STATUS_SERTIFIKAT"], LABFOR: ["HASIL_UJI"], PPATK: ["HASIL_ANALISIS"],
  KEJAKSAAN: ["P19", "P21", "TERIMA_TAHAP_II"], PENGADILAN: ["PENETAPAN", "PUTUSAN_PRAPERADILAN"], LPSK: ["KEPUTUSAN_PERLINDUNGAN"], BAPAS: ["HASIL_LITMAS"],
};

/** Verifikasi tanda tangan (HMAC + jendela waktu 5 menit) lalu tahan pesan sebagai DITERIMA untuk diterapkan petugas. */
export async function terimaPesanMasuk(i: Instansi, waktu: string, tanda: string, body: string) {
  if (!(i in INSTANSI)) throw new GalatIntegrasi("Instansi tidak dikenal");
  if (modeInstansi(i) === "NONAKTIF") throw new GalatIntegrasi("Integrasi belum diaktifkan");
  const t = Date.parse(waktu);
  if (!t || Math.abs(Date.now() - t) > 5 * 60_000) throw new GalatIntegrasi("Waktu permintaan di luar jendela");
  const harap = Buffer.from(tandaTangan(i, waktu, body), "hex"), dapat = Buffer.from(tanda || "", "hex");
  if (harap.length !== dapat.length || !timingSafeEqual(harap, dapat)) {
    await catatAudit({ aksi: "INTEGRASI_TANDA_TANGAN_SALAH", detail: { instansi: i } });
    throw new GalatIntegrasi("Tanda tangan tidak sah");
  }
  const m = JSON.parse(body) as { jenis: string; referensi?: string; nomorLp?: string; data?: Record<string, unknown> };
  if (!JENIS_MASUK[i].includes(m.jenis)) throw new GalatIntegrasi("Jenis pesan tidak dikenal");
  const terkait = m.referensi ? await db.pesanIntegrasi.findFirst({ where: { OR: [{ id: m.referensi }, { referensiLuar: m.referensi }], instansi: i, arah: "KELUAR" } }) : null;
  const perkara = terkait?.perkaraId ? await db.perkara.findUnique({ where: { id: terkait.perkaraId } }) : m.nomorLp ? await db.perkara.findUnique({ where: { nomorLp: m.nomorLp } }) : null;
  if (!perkara) throw new GalatIntegrasi("Perkara tidak ditemukan");
  const pesan = await db.pesanIntegrasi.create({ data: { instansi: i, arah: "MASUK", jenis: m.jenis, mode: modeInstansi(i), perkaraId: perkara.id, terkaitId: terkait?.id ?? null, ringkasan: { ...(m.data ?? {}), berkas: m.data?.berkas ? "(lampiran)" : undefined } as Prisma.InputJsonObject, balasan: (m.data ?? {}) as Prisma.InputJsonObject, status: "DITERIMA", referensiLuar: m.referensi ?? null } });
  await catatAudit({ aksi: "INTEGRASI_MASUK", objekJenis: "Perkara", objekId: perkara.id, detail: { pesanId: pesan.id, instansi: i, jenis: m.jenis } });
  await kirimNotifikasi((await anggotaUnit(perkara.unitId)).map((u) => u.id), { jenis: "INTEGRASI_MASUK", judul: `Data masuk dari ${INSTANSI[i]}: ${m.jenis.replace(/_/g, " ").toLowerCase()} — ${perkara.nomorLp}`, isi: "Periksa dan terapkan di tab Integrasi.", tautan: `/perkara/${perkara.id}/integrasi` });
  return pesan;
}

/** Jenis dokumen berkas untuk lampiran pesan masuk. */
const DOKUMEN_MASUK: Record<string, string> = { HASIL_UJI: "HASIL_LAB", HASIL_ANALISIS: "LAINNYA", P19: "P19", P21: "P21", PENETAPAN: "PENETAPAN_PN", PUTUSAN_PRAPERADILAN: "PUTUSAN_PRAPERADILAN", HASIL_LITMAS: "LAINNYA", KEPUTUSAN_PERLINDUNGAN: "SURAT_LPSK", TERIMA_TAHAP_II: "BA_TAHAP_II" };

/** Petugas menerapkan pesan masuk: lampiran masuk berkas; P-19/P-21 dicatat melalui alur yang sama dengan input manual. */
export async function terapkanPesan(p: Pengguna, pesanId: string) {
  const m = await db.pesanIntegrasi.findUnique({ where: { id: pesanId } });
  if (!m || m.arah !== "MASUK" || !m.perkaraId) throw new GalatIntegrasi("Pesan tidak ditemukan");
  await wajibUbah(p, m.perkaraId);
  if (m.status !== "DITERIMA") throw new GalatIntegrasi("Pesan sudah diproses");
  const d = (m.balasan ?? {}) as { nomorSurat?: string; tanggal?: string; petunjuk?: string[]; berkas?: { nama: string; isi: string }; judul?: string; pihakId?: string };
  let dokumenId: string | undefined;
  if (d.berkas?.isi) {
    const r = await unggahDokumen(p, m.perkaraId, { jenisKode: DOKUMEN_MASUK[m.jenis] ?? "LAINNYA", judul: d.judul ?? `${INSTANSI[m.instansi as Instansi]}: ${m.jenis.replace(/_/g, " ").toLowerCase()}`, nomorSurat: d.nomorSurat ?? "", tanggalDokumen: d.tanggal ?? "", pihakId: d.pihakId ?? "" }, { nama: d.berkas.nama, isi: Buffer.from(d.berkas.isi, "base64") });
    dokumenId = r.dokumenId;
  }
  if (m.instansi === "KEJAKSAAN" && m.jenis === "P19") await catatP19(p, m.perkaraId, { nomorSurat: d.nomorSurat, tanggal: d.tanggal, dokumenId, petunjuk: (d.petunjuk ?? []).join("\n") });
  if (m.instansi === "KEJAKSAAN" && m.jenis === "P21") await catatP21(p, m.perkaraId, { nomorSurat: d.nomorSurat, tanggal: d.tanggal, dokumenId });
  await db.pesanIntegrasi.update({ where: { id: pesanId }, data: { status: "DITERAPKAN", diterapkanOlehId: p.id } });
  await catatAudit({ aksi: "INTEGRASI_DITERAPKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: m.perkaraId, detail: { pesanId, instansi: m.instansi, jenis: m.jenis, dokumenId: dokumenId ?? null } });
  return { dokumenId };
}

export async function abaikanPesan(p: Pengguna, pesanId: string, alasan: string) {
  const m = await db.pesanIntegrasi.findUnique({ where: { id: pesanId } });
  if (!m || m.arah !== "MASUK" || !m.perkaraId) throw new GalatIntegrasi("Pesan tidak ditemukan");
  await wajibUbah(p, m.perkaraId);
  if (alasan.trim().length < 10) throw new GalatIntegrasi("Alasan wajib (min. 10 karakter)");
  await db.pesanIntegrasi.update({ where: { id: pesanId }, data: { status: "DIABAIKAN", galat: alasan.trim(), diterapkanOlehId: p.id } });
  await catatAudit({ aksi: "INTEGRASI_DIABAIKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: m.perkaraId, detail: { pesanId, alasan } });
}

/** SIMULASI: membuat balasan instansi (bertanda tangan sah) untuk melatih/menguji alur pesan masuk. */
export async function simulasikanBalasan(p: Pengguna, pesanKeluarId: string) {
  const k = await db.pesanIntegrasi.findUnique({ where: { id: pesanKeluarId }, include: { perkara: true } });
  if (!k || k.arah !== "KELUAR" || !k.perkaraId) throw new GalatIntegrasi("Pesan tidak ditemukan");
  const i = k.instansi as Instansi;
  if (modeInstansi(i) !== "SIMULASI") throw new GalatIntegrasi("Hanya pada mode SIMULASI");
  await wajibUbah(p, k.perkaraId);
  const pdf = async (judul: string) => { const doc = await PDFDocument.create(); const w = new Penulis(doc, await huruf(doc)); w.teks(`SIMULASI — ${judul}`, { tebal: true }); w.teks(`Perkara ${k.perkara!.nomorLp}`); return Buffer.from(await doc.save()).toString("base64"); };
  const tgl = isoTanggal(new Date());
  const peta: Record<string, { jenis: string; data: Record<string, unknown> }> = {
    "LABFOR:PERMINTAAN_UJI": { jenis: "HASIL_UJI", data: { judul: "Hasil uji Labfor (simulasi)", nomorSurat: `LAB/${k.referensiLuar}`, tanggal: tgl, berkas: { nama: "hasil-lab.pdf", isi: await pdf("Hasil uji laboratorium") } } },
    "PPATK:PERMINTAAN_ANALISIS": { jenis: "HASIL_ANALISIS", data: { judul: "Hasil analisis PPATK (simulasi)", nomorSurat: `LHA/${k.referensiLuar}`, tanggal: tgl, berkas: { nama: "lha.pdf", isi: await pdf("Laporan hasil analisis") } } },
    "KEJAKSAAN:BERKAS_TAHAP_I": { jenis: "P21", data: { nomorSurat: `B-21/${k.referensiLuar}`, tanggal: tgl, berkas: { nama: "p21.pdf", isi: await pdf("P-21 berkas lengkap") } } },
    "PENGADILAN:IZIN_PENYITAAN": { jenis: "PENETAPAN", data: { judul: "Penetapan persetujuan penyitaan (simulasi)", nomorSurat: `PEN/${k.referensiLuar}`, tanggal: tgl, berkas: { nama: "penetapan.pdf", isi: await pdf("Penetapan penyitaan") } } },
    "BAPAS:PERMINTAAN_LITMAS": { jenis: "HASIL_LITMAS", data: { judul: "Hasil penelitian kemasyarakatan (simulasi)", tanggal: tgl, berkas: { nama: "litmas.pdf", isi: await pdf("Litmas") } } },
  };
  const b = peta[`${i}:${k.jenis}`];
  if (!b) throw new GalatIntegrasi("Tidak ada balasan simulasi untuk jenis ini");
  const body = JSON.stringify({ jenis: b.jenis, referensi: k.referensiLuar, data: b.data }), waktu = new Date().toISOString();
  return terimaPesanMasuk(i, waktu, tandaTangan(i, waktu, body), body);
}

// ───────────── Ringkasan ─────────────

export async function daftarPesan(p: Pengguna, perkaraId?: string) {
  const where: Prisma.PesanIntegrasiWhereInput = perkaraId ? { perkaraId, perkara: await wherePerkara(p) } : {};
  return db.pesanIntegrasi.findMany({ where, orderBy: { dibuatPada: "desc" }, take: 100 });
}
