/**
 * Tahanan (fase 9): TH-01 pencatatan, TH-02 penghitung masa & peringatan, TH-03 pengajuan perpanjangan,
 * TH-04 pembebasan demi hukum, B-05 pengingat. Batas waktu berasal dari konfigurasi (BatasPenahanan) dan disalin ke tiap tahap.
 *
 * Perhitungan: penangkapan = mulai + (hari × 24 jam). Penahanan = hari kalender WIB sejak tanggal mulai, berakhir pukul 24.00
 * hari terakhir. Perpanjangan selalu menyambung tepat setelah tahap sebelumnya berakhir.
 */
import { z } from "zod";
import { Prisma, type BatasPenahanan, type Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { punyaHak } from "../matriks-akses";
import { usiaPada, fmtTanggal } from "../hukum/tanggal";
import { atasanDari, kirimNotifikasi, unitDanAtasan } from "../notifikasi";
import { isoTanggal, sisaHari, tanggalWib } from "../rtls/layanan";

export class GalatTahanan extends Error {}

const JAM = 3_600_000, HARI = 86_400_000;
export const LABEL_JENIS_TAHANAN = { RUTAN: "Rumah tahanan negara", RUMAH: "Tahanan rumah", KOTA: "Tahanan kota" } as const;
export const LABEL_STATUS_TAHANAN = { AKTIF: "Ditahan/ditangkap", HARUS_DIBEBASKAN: "HARUS DIBEBASKAN DEMI HUKUM", DIBEBASKAN: "Dibebaskan", DISERAHKAN_TAHAP_II: "Diserahkan ke Penuntut Umum (Tahap II)" } as const;
export const LABEL_PEMBERI = { PENYIDIK: "Penyidik", PENUNTUT_UMUM: "Penuntut Umum", PENGADILAN: "Ketua Pengadilan Negeri" } as const;
export const ALASAN_BEBAS = { PENANGGUHAN: "Penangguhan penahanan", TIDAK_DIPERLUKAN: "Penahanan tidak diperlukan lagi", DEMI_HUKUM: "Demi hukum (masa tahanan habis)", TAHAP_II: "Diserahkan ke Penuntut Umum (Tahap II)", LAINNYA: "Lainnya" } as const;
const DOKUMEN_BEBAS = ["SP_KELUAR_HAN", "BA_KELUAR_HAN", "PENANGGUHAN_HAN"];

// ───────────── Perhitungan (murni) ─────────────

export function hitungBerakhir(jenis: string, mulai: Date, hari: number) {
  if (jenis === "PENANGKAPAN") return new Date(mulai.getTime() + hari * 24 * JAM);
  return new Date(tanggalWib(isoTanggal(mulai)).getTime() + hari * HARI - 1);
}

export function sisaWaktu(berakhir: Date, kini = new Date()) {
  const ms = berakhir.getTime() - kini.getTime();
  return { habis: ms < 0, jam: Math.floor(ms / JAM), hari: sisaHari(berakhir, kini) };
}

type TahapRingkas = { kode: string; jenis: string; mulai: Date; berakhir: Date };

/** Tahap yang sah berikutnya menurut konfigurasi & kelompok umur. */
export function tahapBerikut(batas: BatasPenahanan[], terakhir: string | null, anak: boolean) {
  return batas
    .filter((b) => b.setelah.includes(terakhir ?? "AWAL") && (b.kelompok === "SEMUA" || b.kelompok === (anak ? "ANAK" : "DEWASA")))
    .sort((a, b) => a.urutan - b.urutan);
}

/** Batas paling akhir bila semua perpanjangan yang masih mungkin dikabulkan (rantai perpanjangan). */
export function batasMaksimum(batas: BatasPenahanan[], tahap: TahapRingkas[], anak: boolean) {
  if (!tahap.length) return null;
  const akhir = tahap[tahap.length - 1];
  let kode = akhir.kode, berakhir = akhir.berakhir;
  for (let i = 0; i < 10; i++) {
    const lanjut = tahapBerikut(batas, kode, anak).filter((b) => b.jenis === "PENAHANAN" && b.pemberi !== "PENYIDIK");
    if (!lanjut.length) break;
    const b = lanjut[0];
    berakhir = hitungBerakhir(b.jenis, new Date(berakhir.getTime() + 1), b.hari);
    kode = b.kode;
  }
  return berakhir;
}

/** Jumlah hari dalam tahanan (sejak tahap pertama sampai dibebaskan/kini), dibulatkan ke atas per hari kalender. */
export function hariDitahan(tahap: TahapRingkas[], sampai: Date) {
  if (!tahap.length) return 0;
  const awal = tahap[0].mulai;
  return Math.max(0, Math.floor((tanggalWib(isoTanggal(sampai)).getTime() - tanggalWib(isoTanggal(awal)).getTime()) / HARI) + 1);
}

// ───────────── Hak ─────────────

export async function hakTahanan(p: Pengguna, perkaraId: string) {
  const perkara = punyaHak(p.peran, "TAHANAN", "L") ? await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] } }) : null;
  if (!perkara) return { perkara: null, ubah: false, setujui: false };
  const ubah = (await bolehUbahPerkara(p, perkara)) || (p.peran === "MINDIK" && !!perkara.unitId);
  const setujui = ["KANIT", "KASUBDIT", "DIREKTUR"].includes(p.peran);
  return { perkara, ubah, setujui };
}

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const h = await hakTahanan(p, perkaraId);
  if (!h.ubah) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatTahanan("Anda tidak berwenang mencatat tahanan perkara ini");
  }
  return h.perkara!;
}

const muatBatas = () => db.batasPenahanan.findMany({ orderBy: { urutan: "asc" } });

async function ambilTahanan(id: string) {
  const t = await db.tahanan.findUnique({ where: { id }, include: { perkara: true, pihak: true, tahap: { orderBy: { urutan: "asc" } }, pengajuan: { orderBy: { dibuatPada: "asc" } } } });
  if (!t) throw new GalatTahanan("Data tahanan tidak ditemukan");
  return t;
}

async function validasiDokumen(perkaraId: string, pihakId: string, dokumenId: string, jenisSah: string[]) {
  const d = await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId, status: "AKTIF" }, include: { jenis: true } });
  if (!d) throw new GalatTahanan("Dasar surat harus dokumen aktif di berkas perkara ini");
  if (!jenisSah.includes(d.jenisKode)) throw new GalatTahanan(`Dasar surat harus berjenis: ${jenisSah.join(", ")}`);
  if (d.pihakId && d.pihakId !== pihakId) throw new GalatTahanan("Dasar surat ditujukan kepada pihak lain");
  return d;
}

const tautan = (perkaraId: string) => `/perkara/${perkaraId}/tahanan`;
const waktuLokal = z.string().min(1, "Waktu wajib diisi").transform((s, ctx) => {
  const d = new Date(s.length === 16 ? s + ":00+07:00" : s.length === 10 ? s + "T00:00:00+07:00" : s);
  if (isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: "Waktu tidak valid" });
  return d;
});
const opsional = (v: unknown) => (v === "" || v == null ? undefined : v);

// ───────────── TH-01 Pencatatan ─────────────

const skemaTahap = z.object({
  kode: z.string().min(1, "Pilih tahap"),
  mulai: z.preprocess(opsional, waktuLokal.optional()),
  jenisTahanan: z.preprocess(opsional, z.enum(["RUTAN", "RUMAH", "KOTA"]).optional()),
  lokasi: z.preprocess(opsional, z.string().trim().max(300).optional()),
  dokumenId: z.string().min(1, "Pilih dasar surat"),
  alasanSyarat: z.preprocess(opsional, z.string().trim().max(1000).optional()),
});

type DataTahap = z.output<typeof skemaTahap>;

/** Bangun data satu tahap baru setelah `terakhir` (atau tahap pertama). Memvalidasi urutan, waktu, dasar surat, dan syarat. */
async function susunTahap(perkaraId: string, pihakId: string, anak: boolean, terakhir: TahapRingkas | null, m: DataTahap, kini: Date) {
  const batas = await muatBatas();
  const b = tahapBerikut(batas, terakhir?.kode ?? null, anak).find((x) => x.kode === m.kode);
  if (!b) throw new GalatTahanan(terakhir ? `Tahap ${m.kode} tidak dapat menyusul ${terakhir.kode}${anak ? " (tersangka anak)" : ""}` : `Tahap ${m.kode} tidak dapat menjadi tahap pertama${anak ? " untuk tersangka anak" : ""}`);
  if (b.syaratKhusus && (m.alasanSyarat?.length ?? 0) < 20) throw new GalatTahanan(`Uraikan terpenuhinya syarat: ${b.syaratKhusus} (min. 20 karakter)`);
  let mulai: Date;
  if (!terakhir || terakhir.jenis === "PENANGKAPAN") {
    if (!m.mulai) throw new GalatTahanan("Waktu mulai wajib diisi");
    mulai = m.mulai;
    if (mulai.getTime() > kini.getTime() + 10 * 60_000) throw new GalatTahanan("Waktu mulai tidak boleh di masa depan");
    if (terakhir && (mulai < terakhir.mulai || mulai > terakhir.berakhir))
      throw new GalatTahanan(`Penahanan harus dimulai selama masa penangkapan (${terakhir.mulai.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} – ${terakhir.berakhir.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })})`);
  } else {
    mulai = new Date(terakhir.berakhir.getTime() + 1); // perpanjangan menyambung
  }
  if (b.jenis === "PENAHANAN" && (!m.jenisTahanan || !m.lokasi)) throw new GalatTahanan("Jenis tahanan dan lokasi wajib diisi");
  await validasiDokumen(perkaraId, pihakId, m.dokumenId, b.dasarJenis);
  return { b, mulai, berakhir: hitungBerakhir(b.jenis, mulai, b.hari) };
}

export async function catatTahanan(p: Pengguna, perkaraId: string, input: unknown, kini = new Date()) {
  await wajibUbah(p, perkaraId, "catat tahanan");
  const r = skemaTahap.extend({ pihakId: z.string().min(1, "Pilih tersangka") }).safeParse(input);
  if (!r.success) throw new GalatTahanan(r.error.issues[0].message);
  const m = r.data;
  const pihak = await db.pihak.findFirst({ where: { id: m.pihakId, perkaraId, peran: "TERSANGKA", jenis: "ORANG" } });
  if (!pihak) throw new GalatTahanan("Tahanan harus tersangka orang di perkara ini");
  if (await db.tahanan.findFirst({ where: { pihakId: pihak.id, status: { in: ["AKTIF", "HARUS_DIBEBASKAN"] } } })) throw new GalatTahanan("Tersangka ini masih tercatat dalam tahanan");
  const anak = !!pihak.tanggalLahir && usiaPada(pihak.tanggalLahir, m.mulai ?? kini) < 18;
  const t = await susunTahap(perkaraId, pihak.id, anak, null, m, kini);
  const tahanan = await db.$transaction(async (tx) => {
    const nomor = ((await tx.tahanan.aggregate({ where: { perkaraId }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    return tx.tahanan.create({
      data: {
        perkaraId, nomor, pihakId: pihak.id, anak, dibuatOlehId: p.id,
        tahap: { create: { urutan: 1, kode: t.b.kode, nama: t.b.nama, jenis: t.b.jenis, hari: t.b.hari, jenisTahanan: m.jenisTahanan ?? null, lokasi: m.lokasi ?? null, mulai: t.mulai, berakhir: t.berakhir, dokumenId: m.dokumenId, olehId: p.id } },
      },
    });
  });
  await catatAudit({ aksi: "TAHANAN_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { tahananId: tahanan.id, nomor: tahanan.nomor, kode: t.b.kode, mulai: t.mulai.toISOString(), berakhir: t.berakhir.toISOString(), hari: t.b.hari, anak, alasanSyarat: m.alasanSyarat ?? null } });
  await periksaDemiHukum({ id: tahanan.id }, kini);
  return tahanan;
}

async function buatTahapBerikut(p: Pengguna, tahananId: string, m: DataTahap, kini: Date, aksi: string, detailTambahan: Prisma.InputJsonObject = {}) {
  const t = await ambilTahanan(tahananId);
  const terakhir = t.tahap[t.tahap.length - 1];
  const s = await susunTahap(t.perkaraId, t.pihakId, t.anak, terakhir, { ...m, jenisTahanan: m.jenisTahanan ?? terakhir.jenisTahanan ?? undefined, lokasi: m.lokasi ?? terakhir.lokasi ?? undefined }, kini);
  const tahap = await db.tahapTahanan.create({
    data: { tahananId, urutan: terakhir.urutan + 1, kode: s.b.kode, nama: s.b.nama, jenis: s.b.jenis, hari: s.b.hari, jenisTahanan: m.jenisTahanan ?? terakhir.jenisTahanan, lokasi: m.lokasi ?? terakhir.lokasi, mulai: s.mulai, berakhir: s.berakhir, dokumenId: m.dokumenId, olehId: p.id },
  });
  await catatAudit({ aksi, penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, nomor: t.nomor, kode: s.b.kode, mulai: s.mulai.toISOString(), berakhir: s.berakhir.toISOString(), hari: s.b.hari, alasanSyarat: m.alasanSyarat ?? null, ...detailTambahan } });
  return tahap;
}

/** Tahap berikutnya (penahanan setelah penangkapan, atau perpanjangan). Tidak bisa bila masa sudah habis (TH-04). */
export async function tambahTahap(p: Pengguna, tahananId: string, input: unknown, kini = new Date()) {
  const t = await ambilTahanan(tahananId);
  await wajibUbah(p, t.perkaraId, "tambah tahap tahanan");
  await periksaDemiHukum({ id: tahananId }, kini);
  const kini2 = await db.tahanan.findUniqueOrThrow({ where: { id: tahananId } });
  if (kini2.status === "HARUS_DIBEBASKAN") throw new GalatTahanan("Masa tahanan sudah habis — tersangka harus dibebaskan demi hukum. Bila perpanjangan sebenarnya diberikan tepat waktu, ajukan koreksi untuk disetujui atasan.");
  if (kini2.status !== "AKTIF") throw new GalatTahanan("Tahanan sudah tidak aktif");
  const r = skemaTahap.safeParse(input);
  if (!r.success) throw new GalatTahanan(r.error.issues[0].message);
  const tahap = await buatTahapBerikut(p, tahananId, r.data, kini, "TAHAP_TAHANAN_DICATAT");
  await db.pengajuanPerpanjangan.updateMany({ where: { tahananId, kode: r.data.kode, status: "DIAJUKAN" }, data: { status: "DIKABULKAN", tanggalKeputusan: kini } });
  return tahap;
}

// ───────────── TH-03 Pengajuan perpanjangan ─────────────

const skemaAjuan = z.object({
  kode: z.string().min(1),
  nomorSurat: z.string().trim().min(3, "Nomor surat permintaan wajib diisi"),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid").transform(tanggalWib),
  alasan: z.string().trim().min(20, "Uraikan alasan perpanjangan (min. 20 karakter)").max(3000),
});

export async function ajukanPerpanjangan(p: Pengguna, tahananId: string, input: unknown, kini = new Date()) {
  const t = await ambilTahanan(tahananId);
  await wajibUbah(p, t.perkaraId, "ajukan perpanjangan");
  await periksaDemiHukum({ id: tahananId }, kini);
  if ((await db.tahanan.findUniqueOrThrow({ where: { id: tahananId } })).status !== "AKTIF") throw new GalatTahanan("Masa tahanan sudah habis atau tahanan tidak aktif");
  const r = skemaAjuan.safeParse(input);
  if (!r.success) throw new GalatTahanan(r.error.issues[0].message);
  const m = r.data;
  const batas = await muatBatas();
  const terakhir = t.tahap[t.tahap.length - 1];
  const b = tahapBerikut(batas, terakhir.kode, t.anak).find((x) => x.kode === m.kode && x.pemberi !== "PENYIDIK");
  if (!b) throw new GalatTahanan("Tidak ada perpanjangan yang sah untuk tahap ini");
  if (sisaHari(m.tanggal, kini) > 0) throw new GalatTahanan("Tanggal surat tidak boleh di masa depan");
  if (t.pengajuan.some((x) => x.status === "DIAJUKAN" && x.kode === m.kode)) throw new GalatTahanan("Pengajuan perpanjangan ini sudah ada dan masih menunggu keputusan");
  const a = await db.pengajuanPerpanjangan.create({ data: { tahananId, kode: m.kode, ditujukan: b.pemberi, nomorSurat: m.nomorSurat, tanggal: m.tanggal, alasan: m.alasan, olehId: p.id } });
  await catatAudit({ aksi: "PERPANJANGAN_DIAJUKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, pengajuanId: a.id, kode: m.kode, ditujukan: b.pemberi, nomorSurat: m.nomorSurat } });
  return a;
}

/** Catat keputusan atas pengajuan. Dikabulkan → tahap perpanjangan tercatat menyambung. */
export async function putuskanPengajuan(p: Pengguna, pengajuanId: string, input: { dikabulkan: boolean; nomorKeputusan?: string; tanggalKeputusan?: string; dokumenId?: string; catatan?: string }, kini = new Date()) {
  const a = await db.pengajuanPerpanjangan.findUnique({ where: { id: pengajuanId }, include: { tahanan: true } });
  if (!a) throw new GalatTahanan("Pengajuan tidak ditemukan");
  await wajibUbah(p, a.tahanan.perkaraId, "catat keputusan perpanjangan");
  if (a.status !== "DIAJUKAN") throw new GalatTahanan("Keputusan pengajuan ini sudah dicatat");
  if (!input.tanggalKeputusan || !/^\d{4}-\d{2}-\d{2}$/.test(input.tanggalKeputusan)) throw new GalatTahanan("Tanggal keputusan wajib diisi");
  const tgl = tanggalWib(input.tanggalKeputusan);
  if (input.dikabulkan) {
    if (!input.dokumenId) throw new GalatTahanan("Unggah dan pilih surat perpanjangan sebagai dasar");
    await tambahTahap(p, a.tahananId, { kode: a.kode, dokumenId: input.dokumenId, alasanSyarat: a.alasan }, kini);
  } else if ((input.catatan ?? "").trim().length < 10) throw new GalatTahanan("Catat alasan penolakan (min. 10 karakter)");
  await db.pengajuanPerpanjangan.update({ where: { id: pengajuanId }, data: { status: input.dikabulkan ? "DIKABULKAN" : "DITOLAK", nomorKeputusan: input.nomorKeputusan?.trim() || null, tanggalKeputusan: tgl, catatanKeputusan: input.catatan?.trim() || null } });
  await catatAudit({ aksi: input.dikabulkan ? "PERPANJANGAN_DIKABULKAN" : "PERPANJANGAN_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: a.tahanan.perkaraId, detail: { tahananId: a.tahananId, pengajuanId, kode: a.kode, nomorKeputusan: input.nomorKeputusan ?? null } });
  if (!input.dikabulkan) {
    const perkara = await db.perkara.findUniqueOrThrow({ where: { id: a.tahanan.perkaraId } });
    await kirimNotifikasi(await unitDanAtasan(perkara.unitId), { jenis: "PERPANJANGAN_DITOLAK", judul: `Perpanjangan penahanan T-${a.tahanan.nomor} ditolak — ${perkara.nomorLp}`, isi: "Tersangka wajib dibebaskan paling lambat saat masa tahanan berakhir.", tautan: tautan(perkara.id) });
  }
}

// ───────────── Pembebasan ─────────────

const skemaBebas = z.object({
  alasan: z.enum(Object.keys(ALASAN_BEBAS) as [keyof typeof ALASAN_BEBAS, ...(keyof typeof ALASAN_BEBAS)[]]),
  waktu: waktuLokal,
  dokumenId: z.string().min(1, "Pilih surat/berita acara pengeluaran tahanan"),
  catatan: z.preprocess(opsional, z.string().trim().max(1000).optional()),
});

export async function bebaskan(p: Pengguna, tahananId: string, input: unknown, kini = new Date()) {
  const t = await ambilTahanan(tahananId);
  await wajibUbah(p, t.perkaraId, "bebaskan tahanan");
  if (t.status !== "AKTIF" && t.status !== "HARUS_DIBEBASKAN") throw new GalatTahanan("Tahanan sudah tidak aktif");
  const r = skemaBebas.safeParse(input);
  if (!r.success) throw new GalatTahanan(r.error.issues[0].message);
  const m = r.data;
  if (m.alasan === "LAINNYA" && (m.catatan?.length ?? 0) < 10) throw new GalatTahanan("Jelaskan alasan pembebasan (min. 10 karakter)");
  if (m.waktu < t.tahap[0].mulai) throw new GalatTahanan("Waktu pembebasan sebelum awal tahanan");
  if (m.waktu.getTime() > kini.getTime() + 10 * 60_000) throw new GalatTahanan("Waktu pembebasan tidak boleh di masa depan");
  await validasiDokumen(t.perkaraId, t.pihakId, m.dokumenId, DOKUMEN_BEBAS);
  const berakhir = t.tahap[t.tahap.length - 1].berakhir;
  const terlambat = m.waktu > berakhir ? Math.round(((m.waktu.getTime() - berakhir.getTime()) / JAM) * 10) / 10 : null;
  await db.tahanan.update({
    where: { id: tahananId },
    data: { status: m.alasan === "TAHAP_II" ? "DISERAHKAN_TAHAP_II" : "DIBEBASKAN", dibebaskanPada: m.waktu, alasanBebas: m.alasan, catatanBebas: m.catatan ?? null, dokumenBebasId: m.dokumenId, terlambatJam: terlambat, abaikan: Prisma.DbNull },
  });
  await catatAudit({ aksi: m.alasan === "TAHAP_II" ? "TAHANAN_TAHAP_II" : "TAHANAN_DIBEBASKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, nomor: t.nomor, alasan: m.alasan, waktu: m.waktu.toISOString(), terlambatJam: terlambat, statusSebelum: t.status } });
  if (terlambat) {
    const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
    await kirimNotifikasi([...wassidik.map((w) => w.id), ...(await unitDanAtasan(t.perkara.unitId))], {
      jenis: "PELANGGARAN_BATAS_TAHANAN", judul: `Pelanggaran batas waktu penahanan T-${t.nomor} — ${t.perkara.nomorLp}`, isi: `Dibebaskan ${terlambat} jam setelah masa tahanan berakhir.`, tautan: tautan(t.perkaraId),
    });
  }
}

// ───────────── TH-04 Pembebasan demi hukum ─────────────

/** Tandai otomatis tahanan yang masanya habis tanpa tahap lanjutan. */
export async function periksaDemiHukum(where: Prisma.TahananWhereInput = {}, kini = new Date()) {
  const daftar = await db.tahanan.findMany({ where: { ...where, status: "AKTIF" }, include: { perkara: true, tahap: { orderBy: { urutan: "desc" }, take: 1 } } });
  let n = 0;
  for (const t of daftar) {
    const akhir = t.tahap[0];
    if (!akhir || akhir.berakhir >= kini) continue;
    const r = await db.tahanan.updateMany({ where: { id: t.id, status: "AKTIF" }, data: { status: "HARUS_DIBEBASKAN", demiHukumPada: kini } });
    if (!r.count) continue;
    n++;
    await catatAudit({ aksi: "TAHANAN_DEMI_HUKUM", objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId: t.id, nomor: t.nomor, tahap: akhir.kode, berakhir: akhir.berakhir.toISOString() } });
    const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
    await kirimNotifikasi([...(await unitDanAtasan(t.perkara.unitId)), ...wassidik.map((w) => w.id)], {
      jenis: "TAHANAN_DEMI_HUKUM", judul: `Tahanan T-${t.nomor} HARUS DIBEBASKAN demi hukum — ${t.perkara.nomorLp}`,
      isi: `${akhir.nama} berakhir ${akhir.berakhir.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB tanpa perpanjangan.`,
      tautan: tautan(t.perkaraId), kunci: `tahanan:${t.id}:demihukum:${akhir.id}`,
    });
  }
  return n;
}

const skemaAbaikan = z.object({
  kode: z.string().min(1),
  dokumenId: z.string().min(1, "Pilih surat perpanjangan"),
  nomorKeputusan: z.string().trim().min(3, "Nomor surat perpanjangan wajib diisi"),
  tanggalKeputusan: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal surat perpanjangan wajib diisi"),
  alasan: z.string().trim().min(20, "Jelaskan mengapa perpanjangan terlambat dicatat (min. 20 karakter)"),
});

/** Penanda demi hukum hanya bisa diabaikan bila perpanjangan diberikan sebelum masa berakhir — dengan persetujuan atasan. */
export async function ajukanAbaikan(p: Pengguna, tahananId: string, input: unknown) {
  const t = await ambilTahanan(tahananId);
  await wajibUbah(p, t.perkaraId, "ajukan abaikan demi hukum");
  if (t.status !== "HARUS_DIBEBASKAN") throw new GalatTahanan("Tahanan tidak sedang ditandai demi hukum");
  const r = skemaAbaikan.safeParse(input);
  if (!r.success) throw new GalatTahanan(r.error.issues[0].message);
  const m = r.data;
  const terakhir = t.tahap[t.tahap.length - 1];
  const b = tahapBerikut(await muatBatas(), terakhir.kode, t.anak).find((x) => x.kode === m.kode && x.pemberi !== "PENYIDIK");
  if (!b) throw new GalatTahanan("Tidak ada perpanjangan yang sah untuk tahap ini — tersangka wajib dibebaskan");
  if (tanggalWib(m.tanggalKeputusan) > terakhir.berakhir) throw new GalatTahanan("Perpanjangan diberikan setelah masa tahanan berakhir — tidak dapat mengabaikan pembebasan demi hukum");
  await validasiDokumen(t.perkaraId, t.pihakId, m.dokumenId, b.dasarJenis);
  await db.tahanan.update({ where: { id: tahananId }, data: { abaikan: { ...m, olehId: p.id, olehNama: p.nama, pada: new Date().toISOString() } } });
  await catatAudit({ aksi: "DEMI_HUKUM_ABAIKAN_DIAJUKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, ...m } });
  await kirimNotifikasi((await atasanDari(p)).map((a) => a.id), { jenis: "DEMI_HUKUM_ABAIKAN", judul: `Persetujuan diperlukan: koreksi penanda demi hukum T-${t.nomor} — ${t.perkara.nomorLp}`, isi: `Diajukan oleh ${p.nama}.`, tautan: tautan(t.perkaraId) });
}

export async function putuskanAbaikan(p: Pengguna, tahananId: string, setuju: boolean, catatan: string, kini = new Date()) {
  const t = await ambilTahanan(tahananId);
  const h = await hakTahanan(p, t.perkaraId);
  if (!h.perkara || !h.setujui) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { aksi: "putuskan abaikan demi hukum" } });
    throw new GalatTahanan("Hanya atasan (Kanit/Kasubdit/Direktur) yang dapat memutuskan");
  }
  const a = t.abaikan as (z.output<typeof skemaAbaikan> & { olehId: string }) | null;
  if (t.status !== "HARUS_DIBEBASKAN" || !a) throw new GalatTahanan("Tidak ada pengajuan koreksi yang menunggu keputusan");
  if (a.olehId === p.id) throw new GalatTahanan("Pengaju tidak dapat menyetujui pengajuannya sendiri");
  if (!setuju) {
    if (catatan.trim().length < 10) throw new GalatTahanan("Alasan penolakan wajib diisi (min. 10 karakter)");
    await db.tahanan.update({ where: { id: tahananId }, data: { abaikan: Prisma.DbNull } });
    await catatAudit({ aksi: "DEMI_HUKUM_ABAIKAN_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tahananId, catatan } });
    await kirimNotifikasi([a.olehId], { jenis: "DEMI_HUKUM_ABAIKAN", judul: `Koreksi penanda demi hukum T-${t.nomor} ditolak — ${t.perkara.nomorLp}`, isi: "Tersangka wajib dibebaskan.", tautan: tautan(t.perkaraId) });
    return;
  }
  const r = await db.tahanan.updateMany({ where: { id: tahananId, status: "HARUS_DIBEBASKAN" }, data: { status: "AKTIF", demiHukumPada: null } });
  if (!r.count) throw new GalatTahanan("Status tahanan berubah — muat ulang halaman");
  try {
    await buatTahapBerikut(p, tahananId, { kode: a.kode, dokumenId: a.dokumenId, alasanSyarat: a.alasan }, kini, "DEMI_HUKUM_DIABAIKAN", { diajukanOleh: a.olehId, alasan: a.alasan, nomorKeputusan: a.nomorKeputusan, tanggalKeputusan: a.tanggalKeputusan, catatan });
  } catch (e) {
    await db.tahanan.update({ where: { id: tahananId }, data: { status: "HARUS_DIBEBASKAN", demiHukumPada: kini } });
    throw e;
  }
  await db.tahanan.update({ where: { id: tahananId }, data: { abaikan: Prisma.DbNull } });
  await db.pengajuanPerpanjangan.updateMany({ where: { tahananId, kode: a.kode, status: "DIAJUKAN" }, data: { status: "DIKABULKAN", nomorKeputusan: a.nomorKeputusan, tanggalKeputusan: tanggalWib(a.tanggalKeputusan) } });
  await kirimNotifikasi([a.olehId], { jenis: "DEMI_HUKUM_ABAIKAN", judul: `Koreksi penanda demi hukum T-${t.nomor} disetujui — ${t.perkara.nomorLp}`, isi: "Perpanjangan tercatat; masa tahanan dihitung ulang.", tautan: tautan(t.perkaraId) });
  await periksaDemiHukum({ id: tahananId }, kini); // bila perpanjangan pun sudah habis
}

// ───────────── Tampilan & peringatan (TH-02, B-05, R-04) ─────────────

export async function daftarTahanan(perkaraId: string) {
  return db.tahanan.findMany({
    where: { perkaraId },
    include: { pihak: true, tahap: { orderBy: { urutan: "asc" }, include: { dokumen: true } }, pengajuan: { orderBy: { dibuatPada: "asc" } } },
    orderBy: { nomor: "asc" },
  });
}

export async function ringkasTahanan(t: { anak: boolean; status: string; dibebaskanPada: Date | null; tahap: TahapRingkas[]; pengajuan: { kode: string; status: string }[] }, kini = new Date(), batas?: BatasPenahanan[]) {
  const b = batas ?? (await muatBatas());
  const terakhir = t.tahap[t.tahap.length - 1];
  const berikut = tahapBerikut(b, terakhir?.kode ?? null, t.anak);
  const aktif = t.status === "AKTIF" || t.status === "HARUS_DIBEBASKAN";
  return {
    terakhir, berikut,
    sisa: terakhir && aktif ? sisaWaktu(terakhir.berakhir, kini) : null,
    hariDitahan: hariDitahan(t.tahap, t.dibebaskanPada ?? kini),
    maksimum: aktif ? batasMaksimum(b, t.tahap, t.anak) : null,
    pengajuanTerbuka: t.pengajuan.filter((x) => x.status === "DIAJUKAN"),
  };
}

/** Tahanan aktif dalam sekumpulan perkara + yang harus dibebaskan, untuk dasbor (RM-06). */
export async function tahananKritis(perkaraIds: string[], kini = new Date()) {
  const daftar = await db.tahanan.findMany({
    where: { perkaraId: { in: perkaraIds }, status: { in: ["AKTIF", "HARUS_DIBEBASKAN"] } },
    include: { tahap: { orderBy: { urutan: "desc" }, take: 1 } },
  });
  return daftar.map((t) => ({ id: t.id, perkaraId: t.perkaraId, nomor: t.nomor, status: t.status, berakhir: t.tahap[0]?.berakhir, sisaHari: t.tahap[0] ? sisaHari(t.tahap[0].berakhir, kini) : 0, habis: t.status === "HARUS_DIBEBASKAN" || (t.tahap[0] ? t.tahap[0].berakhir < kini : false) }));
}

const AMBANG = [1, 3, 7] as const;

/** R-04/TH-02: tandai demi hukum, lalu peringatan H-7/H-3/H-1 (penahanan) dan ≤ 6 jam (penangkapan). Aman diulang. */
export async function pindaiTahanan(kini = new Date()) {
  let n = await periksaDemiHukum({}, kini);
  const batas = await muatBatas();
  const daftar = await db.tahanan.findMany({ where: { status: "AKTIF" }, include: { perkara: true, tahap: { orderBy: { urutan: "asc" } }, pengajuan: true } });
  for (const t of daftar) {
    const akhir = t.tahap[t.tahap.length - 1];
    const s = sisaWaktu(akhir.berakhir, kini);
    let ambang: string | undefined;
    if (akhir.jenis === "PENANGKAPAN") ambang = s.jam < 6 ? "6JAM" : undefined;
    else ambang = AMBANG.find((a) => s.hari <= a)?.toString();
    if (!ambang) continue;
    const lanjut = tahapBerikut(batas, akhir.kode, t.anak);
    const perpanjangan = lanjut.filter((b) => b.pemberi !== "PENYIDIK");
    const diajukan = t.pengajuan.some((x) => x.status === "DIAJUKAN");
    const saran = akhir.jenis === "PENANGKAPAN"
      ? "Tetapkan penahanan atau bebaskan sebelum masa penangkapan habis."
      : perpanjangan.length ? (diajukan ? "Pengajuan perpanjangan menunggu keputusan." : `Ajukan ${perpanjangan[0].nama.toLowerCase()} atau siapkan pembebasan.`) : "Tidak ada perpanjangan lagi — siapkan pembebasan atau Tahap II.";
    n += await kirimNotifikasi(await unitDanAtasan(t.perkara.unitId), {
      jenis: "TAHANAN_BATAS",
      judul: `${ambang === "6JAM" ? "Penangkapan berakhir < 6 jam" : `H-${ambang}: masa tahanan berakhir`} — T-${t.nomor} ${t.perkara.nomorLp}`,
      isi: `${akhir.nama} berakhir ${fmtTanggal(akhir.berakhir)}${ambang === "6JAM" ? ` pukul ${akhir.berakhir.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} WIB` : ""}. ${saran}`,
      tautan: tautan(t.perkaraId), kunci: `tahanan:${akhir.id}:${ambang}`,
    });
  }
  return n;
}
