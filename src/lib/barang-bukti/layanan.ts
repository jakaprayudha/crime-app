/**
 * Barang bukti (fase 10): BB-01 registrasi, BB-02 rantai penguasaan + serah terima dengan pindai QR,
 * BB-03 verifikasi ulang hash bukti elektronik, BB-04 status beserta dokumen dasar, BB-05 penanganan khusus.
 *
 * Rantai penguasaan: setiap mutasi yang selesai diberi hashRantai = SHA-256(hash sebelumnya + isi mutasi),
 * sehingga perubahan langsung di database dapat dideteksi (verifikasiRantai).
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { BarangBukti, MutasiBarangBukti, Pengguna, StatusBarangBukti } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, jalurRoom, wherePerkara } from "../akses";
import { punyaHak } from "../matriks-akses";
import { bacaBerkas, GalatIntegritas, simpanBerkas, ukuranMaksByte } from "../penyimpanan";
import { deteksiJenis } from "../dokumen/deteksi";
import { atasanDari, kirimNotifikasi, unitDanAtasan } from "../notifikasi";
import { sisaHari } from "../rtls/layanan";

export class GalatBb extends Error {}

type Tujuan = { nama: string; internal: boolean; status: StatusBarangBukti; dokumen: string[]; persetujuan?: boolean; akhir?: boolean; periksaHash?: boolean };
export const TUJUAN: Record<string, Tujuan> = {
  PENYIDIK: { nama: "Penyidik unit", internal: true, status: "DISITA", dokumen: [] },
  GUDANG: { nama: "Gudang barang bukti (Mindik)", internal: true, status: "DISITA", dokumen: [] },
  LABFOR: { nama: "Laboratorium forensik", internal: false, status: "DIPERIKSA", dokumen: ["PERMINTAAN_PEMERIKSAAN_BB", "BA_SERAH_TERIMA_BB"], periksaHash: true },
  AHLI: { nama: "Ahli", internal: false, status: "DIPERIKSA", dokumen: ["PERMINTAAN_PEMERIKSAAN_BB", "BA_SERAH_TERIMA_BB"], periksaHash: true },
  RUPBASAN: { nama: "Rupbasan / tempat penitipan", internal: false, status: "DITITIPKAN", dokumen: ["BA_TITIP_BB"] },
  PEMILIK: { nama: "Dikembalikan kepada yang berhak", internal: false, status: "DIKEMBALIKAN", dokumen: ["BA_KEMBALI_BB"], persetujuan: true, akhir: true },
  PEMUSNAHAN: { nama: "Dimusnahkan", internal: false, status: "DIMUSNAHKAN", dokumen: ["BA_MUSNAH_BB"], persetujuan: true, akhir: true },
  KEJAKSAAN: { nama: "Penuntut Umum (Tahap II)", internal: false, status: "DISERAHKAN_TAHAP_II", dokumen: ["BA_TAHAP_II"], akhir: true },
};
/** Dokumen dasar saat barang kembali dari pihak luar ke penguasaan internal. */
const DOKUMEN_KEMBALI = ["BA_SERAH_TERIMA_BB", "HASIL_LAB"];
export const STATUS_AKHIR: StatusBarangBukti[] = ["DIKEMBALIKAN", "DIMUSNAHKAN", "DISERAHKAN_TAHAP_II"];
export const LABEL_STATUS_BB: Record<StatusBarangBukti, string> = {
  DISITA: "Disita (dalam penguasaan)", DIPERIKSA: "Diperiksa Labfor/Ahli", DITITIPKAN: "Dititipkan", DIKEMBALIKAN: "Dikembalikan", DIMUSNAHKAN: "Dimusnahkan", DISERAHKAN_TAHAP_II: "Diserahkan Tahap II",
};
const ALGORITMA = { "SHA-256": "sha256", "SHA-1": "sha1", MD5: "md5" } as const;

// ───────────── Hak ─────────────

export async function hakBb(p: Pengguna, perkaraId: string) {
  const perkara = punyaHak(p.peran, "BARANG_BUKTI", "L") && p.peran !== "AHLI" ? await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] } }) : null;
  if (!perkara) return { perkara: null, ubah: false, setujui: false };
  return { perkara, ubah: (await bolehUbahPerkara(p, perkara)) || (p.peran === "MINDIK" && !!perkara.unitId), setujui: ["KANIT", "KASUBDIT", "DIREKTUR"].includes(p.peran) };
}

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const h = await hakBb(p, perkaraId);
  if (!h.ubah) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatBb("Anda tidak berwenang mengelola barang bukti perkara ini");
  }
  return h.perkara!;
}

async function ambilBb(id: string) {
  const bb = await db.barangBukti.findUnique({ where: { id }, include: { perkara: true, kategori: true, mutasi: { orderBy: { urutan: "asc" } } } });
  if (!bb) throw new GalatBb("Barang bukti tidak ditemukan");
  return bb;
}

async function validasiDokumen(perkaraId: string, dokumenId: string | undefined, jenisSah: string[], wajib = true) {
  if (!dokumenId) {
    if (wajib && jenisSah.length) throw new GalatBb(`Dokumen dasar wajib: ${jenisSah.join(" / ")}`);
    return null;
  }
  const d = await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId, status: "AKTIF" } });
  if (!d) throw new GalatBb("Dokumen dasar harus dokumen aktif di berkas perkara ini");
  if (jenisSah.length && !jenisSah.includes(d.jenisKode)) throw new GalatBb(`Dokumen dasar harus berjenis: ${jenisSah.join(" / ")}`);
  return d;
}

/** Penerima internal yang sah: penyidik/Kanit unit (PENYIDIK) atau Mindik direktorat (GUDANG). */
export async function penerimaSah(perkaraId: string, tujuan: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { unit: true } });
  if (!perkara.unit) return [];
  if (tujuan === "PENYIDIK") return db.pengguna.findMany({ where: { roomId: perkara.unitId, aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } }, orderBy: { nama: "asc" } });
  if (tujuan === "GUDANG") {
    const dit = (await jalurRoom(perkara.unit)).find((r) => r.tingkat === "DIREKTORAT");
    return dit ? db.pengguna.findMany({ where: { roomId: dit.id, aktif: true, peran: "MINDIK" }, orderBy: { nama: "asc" } }) : [];
  }
  return [];
}

// ───────────── Rantai penguasaan ─────────────

const isiRantai = (m: Pick<MutasiBarangBukti, "urutan" | "tujuan" | "dariId" | "dariLuar" | "keId" | "keLuar" | "statusSesudah" | "dokumenId" | "selesaiPada" | "labelDipindai" | "hashDiperiksa">) =>
  JSON.stringify([m.urutan, m.tujuan, m.dariId, m.dariLuar, m.keId, m.keLuar, m.statusSesudah, m.dokumenId, m.selesaiPada?.toISOString() ?? null, m.labelDipindai, m.hashDiperiksa]);
const hashBerantai = (sebelum: string, m: Parameters<typeof isiRantai>[0]) => createHash("sha256").update(sebelum + "|" + isiRantai(m)).digest("hex");

/** Periksa rantai: hash berantai utuh dan pemegang bersambung (penerima mutasi = pengirim mutasi berikutnya). */
export function verifikasiRantai(mutasi: MutasiBarangBukti[]) {
  const masalah: string[] = [];
  let prev = "", pemegang: { id: string | null; luar: string | null } | null = null;
  for (const m of mutasi.filter((x) => x.status === "SELESAI").sort((a, b) => a.urutan - b.urutan)) {
    if (!m.hashRantai || m.hashRantai !== hashBerantai(prev, m)) masalah.push(`Mutasi #${m.urutan}: data rantai berubah setelah dicatat`);
    if (pemegang && (m.dariId ?? null) !== pemegang.id) masalah.push(`Mutasi #${m.urutan}: pengirim bukan pemegang sebelumnya`);
    if (pemegang && !m.dariId && (m.dariLuar ?? null) !== pemegang.luar) masalah.push(`Mutasi #${m.urutan}: pengirim luar tidak sesuai pemegang sebelumnya`);
    if (!pemegang && m.tujuan !== "SITA") masalah.push("Rantai tidak diawali penyitaan");
    prev = m.hashRantai ?? "";
    pemegang = { id: m.keId, luar: m.keLuar };
  }
  return { utuh: masalah.length === 0, masalah };
}

/** Selesaikan mutasi: terapkan ke barang bukti dan sambungkan ke rantai. */
async function selesaikan(mutasiId: string, olehId: string, tambahan: Partial<Pick<MutasiBarangBukti, "labelDipindai" | "disetujuiOlehId">> = {}) {
  return db.$transaction(async (tx) => {
    const m = await tx.mutasiBarangBukti.findUniqueOrThrow({ where: { id: mutasiId } });
    const sebelum = await tx.mutasiBarangBukti.findFirst({ where: { barangBuktiId: m.barangBuktiId, status: "SELESAI", urutan: { lt: m.urutan } }, orderBy: { urutan: "desc" } });
    const data = { ...m, ...tambahan, status: "SELESAI" as const, selesaiPada: new Date() };
    const hashRantai = hashBerantai(sebelum?.hashRantai ?? "", data);
    const r = await tx.mutasiBarangBukti.updateMany({ where: { id: mutasiId, status: m.status }, data: { ...tambahan, status: "SELESAI", selesaiPada: data.selesaiPada, hashRantai } });
    if (!r.count) throw new GalatBb("Mutasi sudah diproses pengguna lain — muat ulang halaman");
    await tx.barangBukti.update({ where: { id: m.barangBuktiId }, data: { status: m.statusSesudah, pemegangId: m.keId, pemegangLuar: m.keLuar, ...(m.lokasi ? { lokasiSimpan: m.lokasi } : {}) } });
    return { ...m, ...data, hashRantai, olehId };
  });
}

// ───────────── BB-03 hash ─────────────

function hashDengan(algoritma: string, isi: Buffer) {
  const a = ALGORITMA[algoritma as keyof typeof ALGORITMA];
  return a ? createHash(a).update(isi).digest("hex") : null;
}

/** Verifikasi ulang salinan forensik: integritas penyimpanan + kecocokan dengan hash berita acara akuisisi. */
export async function verifikasiHash(bb: Pick<BarangBukti, "id" | "perkaraId" | "label" | "salinanKunci" | "salinanSha256" | "hashAkuisisi" | "algoritmaHash">, olehId: string | null, konteks: string) {
  if (!bb.salinanKunci || !bb.salinanSha256) return { hasil: "TIDAK_DI_SISTEM" as const, isi: null };
  let isi: Buffer | null = null, hasil: "COCOK" | "TIDAK_COCOK" = "COCOK", galat: string | null = null;
  try {
    isi = await bacaBerkas(bb.salinanKunci, bb.salinanSha256);
    if (bb.hashAkuisisi && bb.algoritmaHash && hashDengan(bb.algoritmaHash, isi) !== bb.hashAkuisisi.toLowerCase()) { hasil = "TIDAK_COCOK"; galat = "Hash salinan berbeda dengan berita acara akuisisi"; }
  } catch (e) {
    if (!(e instanceof GalatIntegritas)) throw e;
    hasil = "TIDAK_COCOK"; galat = e.message;
  }
  await db.barangBukti.update({ where: { id: bb.id }, data: { hashDiperiksaPada: new Date(), hashHasil: hasil } });
  await catatAudit({ aksi: hasil === "COCOK" ? "BB_HASH_COCOK" : "INTEGRITAS_GAGAL", penggunaId: olehId, objekJenis: "BarangBukti", objekId: bb.id, detail: { perkaraId: bb.perkaraId, konteks, galat } });
  if (hasil !== "COCOK") {
    const perkara = await db.perkara.findUniqueOrThrow({ where: { id: bb.perkaraId } });
    const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
    await kirimNotifikasi([...(await unitDanAtasan(perkara.unitId)), ...wassidik.map((w) => w.id)], {
      jenis: "BB_INTEGRITAS", judul: `Hash barang bukti ${bb.label} TIDAK COCOK — ${perkara.nomorLp}`, isi: `Terdeteksi saat ${konteks}. Salinan tidak boleh dipakai sampai diperiksa.`, tautan: `/perkara/${bb.perkaraId}/barang-bukti/${bb.id}`,
    });
  }
  return { hasil, isi: hasil === "COCOK" ? isi : null };
}

// ───────────── BB-01 Registrasi ─────────────

const opsional = (v: unknown) => (v === "" || v == null ? undefined : v);
const waktuLokal = z.string().min(1, "Waktu penyitaan wajib diisi").transform((s, ctx) => {
  const d = new Date(s.length === 16 ? s + ":00+07:00" : s.length === 10 ? s + "T00:00:00+07:00" : s);
  if (isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: "Waktu tidak valid" });
  return d;
});
const skemaRegistrasi = z.object({
  nama: z.string().trim().min(3, "Nama barang wajib diisi").max(200),
  kategoriKode: z.string().min(1, "Pilih kategori"),
  jumlah: z.string().trim().min(1, "Jumlah wajib diisi (mis. 1 unit, 12,5 gram)").max(100),
  ciri: z.string().trim().min(5, "Uraikan ciri barang (min. 5 karakter)").max(3000),
  pihakAsalId: z.preprocess(opsional, z.string().optional()),
  disitaPada: waktuLokal,
  dokumenSitaId: z.string().min(1, "Pilih berita acara penyitaan"),
  dokumenIzinId: z.preprocess(opsional, z.string().optional()),
  lokasiSimpan: z.string().trim().min(3, "Lokasi penyimpanan wajib diisi").max(300),
  penangananKhusus: z.preprocess(opsional, z.string().trim().max(2000).optional()),
  hashAkuisisi: z.preprocess(opsional, z.string().trim().toLowerCase().regex(/^[0-9a-f]{32,64}$/, "Nilai hash harus heksadesimal").optional()),
  algoritmaHash: z.preprocess(opsional, z.enum(["SHA-256", "SHA-1", "MD5"]).optional()),
});

const PANJANG_HASH = { "SHA-256": 64, "SHA-1": 40, MD5: 32 } as const;

export type BerkasMasuk = { nama: string; isi: Buffer };

function buatLabel(kini = new Date()) {
  const ym = new Date(kini.getTime() + 7 * 3600_000).toISOString().slice(0, 7).replace("-", "");
  const acak = randomBytes(5).toString("base64url").replace(/[-_]/g, "X").slice(0, 6).toUpperCase();
  return `BB-${ym}-${acak}`;
}

export async function registrasi(p: Pengguna, perkaraId: string, input: unknown, salinan?: BerkasMasuk | null, kini = new Date()) {
  await wajibUbah(p, perkaraId, "registrasi barang bukti");
  const r = skemaRegistrasi.safeParse(input);
  if (!r.success) throw new GalatBb(r.error.issues[0].message);
  const m = r.data;
  const kategori = await db.kategoriBarangBukti.findUnique({ where: { kode: m.kategoriKode } });
  if (!kategori) throw new GalatBb("Kategori tidak dikenal");
  if (m.disitaPada.getTime() > kini.getTime() + 10 * 60_000) throw new GalatBb("Waktu penyitaan tidak boleh di masa depan");
  if (m.pihakAsalId && !(await db.pihak.findFirst({ where: { id: m.pihakAsalId, perkaraId } }))) throw new GalatBb("Pihak asal tidak terdaftar di perkara ini");
  const sita = await validasiDokumen(perkaraId, m.dokumenSitaId, ["BA_SITA"]);
  await validasiDokumen(perkaraId, m.dokumenIzinId, ["PENETAPAN_PN"], false);
  if (kategori.khusus && (m.penangananKhusus?.length ?? 0) < 20) throw new GalatBb(`Barang ${kategori.nama.toLowerCase()} wajib penanganan khusus — catat penanganan yang dilakukan (min. 20 karakter)`);
  let simpan: Awaited<ReturnType<typeof simpanBerkas>> | null = null;
  if (kategori.elektronik) {
    if (!m.hashAkuisisi || !m.algoritmaHash) throw new GalatBb("Bukti elektronik wajib mencantumkan nilai hash & algoritmanya dari berita acara akuisisi");
    if (m.hashAkuisisi.length !== PANJANG_HASH[m.algoritmaHash]) throw new GalatBb(`Panjang nilai ${m.algoritmaHash} tidak sesuai`);
  }
  if (salinan?.isi.length) {
    if (!kategori.elektronik) throw new GalatBb("Salinan forensik hanya untuk bukti elektronik");
    if (salinan.isi.length > ukuranMaksByte()) throw new GalatBb(`Salinan melebihi ${Math.round(ukuranMaksByte() / 1048576)} MB — simpan di media forensik terpisah dan catat hash-nya saja`);
    if (hashDengan(m.algoritmaHash!, salinan.isi) !== m.hashAkuisisi) throw new GalatBb("Hash salinan forensik tidak cocok dengan berita acara akuisisi — periksa file atau nilai hash");
    simpan = await simpanBerkas(salinan.isi);
  }
  const bb = await db.$transaction(async (tx) => {
    const nomor = ((await tx.barangBukti.aggregate({ where: { perkaraId }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    return tx.barangBukti.create({
      data: {
        perkaraId, nomor, label: buatLabel(kini), nama: m.nama, kategoriKode: kategori.kode, jumlah: m.jumlah, ciri: m.ciri, pihakAsalId: m.pihakAsalId ?? null,
        disitaPada: m.disitaPada, dokumenSitaId: m.dokumenSitaId, dokumenIzinId: m.dokumenIzinId ?? null, lokasiSimpan: m.lokasiSimpan,
        penangananKhusus: m.penangananKhusus ?? null, hashAkuisisi: m.hashAkuisisi ?? null, algoritmaHash: m.algoritmaHash ?? null,
        salinanKunci: simpan?.kunci ?? null, salinanSha256: simpan?.sha256 ?? null, salinanNama: salinan?.nama.slice(0, 200) ?? null, salinanUkuran: simpan?.ukuran ?? null,
        hashDiperiksaPada: simpan ? kini : null, hashHasil: simpan ? "COCOK" : null,
        pemegangId: p.id, dibuatOlehId: p.id,
        mutasi: { create: { urutan: 1, tujuan: "SITA", dariLuar: "Lokasi penyitaan", keId: p.id, lokasi: m.lokasiSimpan, statusSesudah: "DISITA", dokumenId: sita!.id, status: "MENUNGGU_PENERIMA", dibuatOlehId: p.id } },
      },
      include: { mutasi: true },
    });
  });
  await selesaikan(bb.mutasi[0].id, p.id, { labelDipindai: false });
  await catatAudit({ aksi: "BB_DIREGISTRASI", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bb.id, detail: { perkaraId, label: bb.label, kategori: kategori.kode, salinanSha256: simpan?.sha256 ?? null, hashAkuisisi: m.hashAkuisisi ?? null } });
  if (kategori.khusus) {
    const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
    await kirimNotifikasi([...(await unitDanAtasan(perkara.unitId)), ...(await penerimaSah(perkaraId, "GUDANG")).map((x) => x.id)], {
      jenis: "BB_KHUSUS", judul: `Barang bukti penanganan khusus (${kategori.nama}) — ${perkara.nomorLp}`, isi: `${bb.label}: ${kategori.panduan ?? "lihat panduan"}`, tautan: `/perkara/${perkaraId}/barang-bukti/${bb.id}`,
    });
  }
  return bb;
}

export async function tambahFoto(p: Pengguna, bbId: string, berkas: BerkasMasuk) {
  const bb = await ambilBb(bbId);
  await wajibUbah(p, bb.perkaraId, "foto barang bukti");
  const jenis = deteksiJenis(berkas.isi, berkas.nama);
  if (!jenis || !jenis.mime.startsWith("image/")) throw new GalatBb("Foto harus berupa PNG atau JPG");
  if (berkas.isi.length > ukuranMaksByte()) throw new GalatBb("Ukuran foto melebihi batas");
  const s = await simpanBerkas(berkas.isi);
  const f = await db.fotoBarangBukti.create({ data: { barangBuktiId: bbId, kunciPenyimpanan: s.kunci, sha256: s.sha256, mime: jenis.mime, ukuran: s.ukuran, olehId: p.id } });
  await catatAudit({ aksi: "BB_FOTO_DITAMBAH", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bbId, detail: { sha256: s.sha256 } });
  return f;
}

export async function unggahSalinan(p: Pengguna, bbId: string, berkas: BerkasMasuk) {
  const bb = await ambilBb(bbId);
  await wajibUbah(p, bb.perkaraId, "salinan forensik");
  if (!bb.kategori.elektronik) throw new GalatBb("Salinan forensik hanya untuk bukti elektronik");
  if (bb.salinanKunci) throw new GalatBb("Salinan forensik sudah tersimpan dan tidak dapat diganti");
  if (berkas.isi.length > ukuranMaksByte()) throw new GalatBb("Salinan melebihi batas unggah — simpan di media forensik terpisah");
  if (hashDengan(bb.algoritmaHash!, berkas.isi) !== bb.hashAkuisisi) throw new GalatBb("Hash salinan forensik tidak cocok dengan berita acara akuisisi");
  const s = await simpanBerkas(berkas.isi);
  await db.barangBukti.update({ where: { id: bbId }, data: { salinanKunci: s.kunci, salinanSha256: s.sha256, salinanNama: berkas.nama.slice(0, 200), salinanUkuran: s.ukuran, hashDiperiksaPada: new Date(), hashHasil: "COCOK" } });
  await catatAudit({ aksi: "BB_SALINAN_DIUNGGAH", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bbId, detail: { sha256: s.sha256 } });
}

// ───────────── BB-02 / BB-04 Mutasi ─────────────

const skemaMutasi = z.object({
  tujuan: z.enum(Object.keys(TUJUAN) as [string, ...string[]]),
  keId: z.preprocess(opsional, z.string().optional()),
  keLuar: z.preprocess(opsional, z.string().trim().min(3).max(200).optional()),
  lokasi: z.preprocess(opsional, z.string().trim().max(300).optional()),
  dokumenId: z.preprocess(opsional, z.string().optional()),
  catatan: z.preprocess(opsional, z.string().trim().max(1000).optional()),
  label: z.preprocess(opsional, z.string().trim().optional()),
});

/** Mulai serah terima / perubahan status. Internal → menunggu konfirmasi penerima (pindai QR); pengembalian & pemusnahan → menunggu atasan. */
export async function mutasi(p: Pengguna, bbId: string, input: unknown) {
  const bb = await ambilBb(bbId);
  await wajibUbah(p, bb.perkaraId, "mutasi barang bukti");
  const r = skemaMutasi.safeParse(input);
  if (!r.success) throw new GalatBb(r.error.issues[0].message);
  const m = r.data;
  const t = TUJUAN[m.tujuan];
  if (STATUS_AKHIR.includes(bb.status)) throw new GalatBb(`Barang bukti sudah ${LABEL_STATUS_BB[bb.status].toLowerCase()} — rantai penguasaan berakhir`);
  if (bb.mutasi.some((x) => x.status === "MENUNGGU_PENERIMA" || x.status === "MENUNGGU_PERSETUJUAN")) throw new GalatBb("Masih ada serah terima yang belum selesai");
  if (bb.pemegangId && bb.pemegangId !== p.id) throw new GalatBb("Hanya pemegang saat ini yang dapat menyerahkan barang bukti ini");
  const dariLuar = !bb.pemegangId;
  let keId: string | null = null, keLuar: string | null = null;
  if (t.internal) {
    if (!m.keId) throw new GalatBb("Pilih penerima");
    if (!(await penerimaSah(bb.perkaraId, m.tujuan)).some((x) => x.id === m.keId)) throw new GalatBb(m.tujuan === "GUDANG" ? "Penerima gudang harus Mindik direktorat perkara" : "Penerima harus penyidik/Kanit unit pemilik perkara");
    if (m.keId === bb.pemegangId) throw new GalatBb("Penerima sama dengan pemegang saat ini");
    keId = m.keId;
  } else {
    keLuar = m.keLuar ?? (m.tujuan === "PEMUSNAHAN" ? "Pemusnahan" : null);
    if (!keLuar) throw new GalatBb("Sebutkan nama penerima/instansi");
  }
  const jenisDok = t.internal ? (dariLuar ? DOKUMEN_KEMBALI : []) : t.dokumen;
  const dok = await validasiDokumen(bb.perkaraId, m.dokumenId, jenisDok);
  // BB-03: hash diperiksa ulang setiap kali dikirim ke Labfor/Ahli
  let hashDiperiksa: string | null = null;
  if (t.periksaHash && bb.kategori.elektronik) {
    const v = await verifikasiHash(bb, p.id, `serah terima ke ${t.nama}`);
    if (v.hasil === "TIDAK_COCOK") throw new GalatBb("Hash salinan forensik TIDAK COCOK — pengiriman dibatalkan dan kejadian dicatat");
    hashDiperiksa = v.hasil;
  }
  const mandiri = t.internal && keId === p.id; // dicatat sendiri oleh penerima (barang kembali dari pihak luar)
  if (mandiri && m.label !== bb.label) throw new GalatBb("Pindai/ketik label barang bukti untuk mengonfirmasi barang ada di tangan Anda");
  const statusMutasi = t.persetujuan ? "MENUNGGU_PERSETUJUAN" : t.internal && !mandiri ? "MENUNGGU_PENERIMA" : "SELESAI";
  const urutan = Math.max(...bb.mutasi.map((x) => x.urutan)) + 1;
  const baru = await db.mutasiBarangBukti.create({
    data: {
      barangBuktiId: bbId, urutan, tujuan: m.tujuan, dariId: bb.pemegangId, dariLuar: bb.pemegangLuar, keId, keLuar, lokasi: m.lokasi ?? null,
      statusSebelum: bb.status, statusSesudah: t.status, dokumenId: dok?.id ?? null, catatan: m.catatan ?? null, hashDiperiksa,
      status: statusMutasi === "SELESAI" ? "MENUNGGU_PENERIMA" : statusMutasi, dibuatOlehId: p.id,
    },
  });
  await catatAudit({ aksi: "BB_MUTASI_DIBUAT", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bbId, detail: { perkaraId: bb.perkaraId, urutan, tujuan: m.tujuan, keId, keLuar, status: statusMutasi, hashDiperiksa } });
  if (statusMutasi === "SELESAI") await selesaikan(baru.id, p.id, { labelDipindai: mandiri });
  const tautan = `/perkara/${bb.perkaraId}/barang-bukti/${bbId}`;
  if (statusMutasi === "MENUNGGU_PENERIMA") await kirimNotifikasi([keId], { jenis: "BB_SERAH_TERIMA", judul: `Konfirmasi serah terima barang bukti ${bb.label} — ${bb.perkara.nomorLp}`, isi: `Dari ${p.nama}. Pindai QR pada label barang untuk menerima.`, tautan });
  if (statusMutasi === "MENUNGGU_PERSETUJUAN") await kirimNotifikasi((await atasanDari(p)).map((a) => a.id), { jenis: "BB_PERSETUJUAN", judul: `Persetujuan ${t.nama.toLowerCase()} barang bukti ${bb.label} — ${bb.perkara.nomorLp}`, isi: `Diajukan oleh ${p.nama}.`, tautan });
  return { ...baru, status: statusMutasi };
}

/** Penerima internal mengonfirmasi serah terima; label harus cocok (dari pindai QR atau diketik dari label fisik). */
export async function terima(p: Pengguna, mutasiId: string, label: string) {
  const m = await db.mutasiBarangBukti.findUnique({ where: { id: mutasiId }, include: { barangBukti: { include: { perkara: true } } } });
  if (!m || m.status !== "MENUNGGU_PENERIMA") throw new GalatBb("Tidak ada serah terima yang menunggu konfirmasi");
  if (m.keId !== p.id) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { aksi: "terima barang bukti" } });
    throw new GalatBb("Serah terima ini ditujukan kepada pengguna lain");
  }
  if (label.trim().toUpperCase() !== m.barangBukti.label) {
    await catatAudit({ aksi: "BB_LABEL_TIDAK_COCOK", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { dimasukkan: label.slice(0, 40) } });
    throw new GalatBb("Label tidak cocok dengan barang bukti yang diserahkan");
  }
  await selesaikan(mutasiId, p.id, { labelDipindai: true });
  await catatAudit({ aksi: "BB_DITERIMA", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { perkaraId: m.barangBukti.perkaraId, urutan: m.urutan, dariId: m.dariId } });
  await kirimNotifikasi([m.dibuatOlehId], { jenis: "BB_DITERIMA", judul: `Barang bukti ${m.barangBukti.label} diterima ${p.nama}`, isi: m.barangBukti.perkara.nomorLp, tautan: `/perkara/${m.barangBukti.perkaraId}/barang-bukti/${m.barangBuktiId}` });
}

/** Pengembalian/pemusnahan: persetujuan atasan (bukan pengaju). */
export async function putuskanMutasi(p: Pengguna, mutasiId: string, setuju: boolean, catatan: string) {
  const m = await db.mutasiBarangBukti.findUnique({ where: { id: mutasiId }, include: { barangBukti: { include: { perkara: true } } } });
  if (!m || m.status !== "MENUNGGU_PERSETUJUAN") throw new GalatBb("Tidak ada mutasi yang menunggu persetujuan");
  const h = await hakBb(p, m.barangBukti.perkaraId);
  if (!h.perkara || !h.setujui) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { aksi: "setujui mutasi" } });
    throw new GalatBb("Hanya atasan (Kanit/Kasubdit/Direktur) yang dapat menyetujui");
  }
  if (m.dibuatOlehId === p.id) throw new GalatBb("Pengaju tidak dapat menyetujui sendiri");
  if (setuju) await selesaikan(mutasiId, p.id, { disetujuiOlehId: p.id });
  else {
    if (catatan.trim().length < 10) throw new GalatBb("Alasan penolakan wajib (min. 10 karakter)");
    await db.mutasiBarangBukti.update({ where: { id: mutasiId }, data: { status: "DIBATALKAN", catatan: `${m.catatan ? m.catatan + " · " : ""}Ditolak: ${catatan.trim()}`, disetujuiOlehId: p.id } });
  }
  await catatAudit({ aksi: setuju ? "BB_MUTASI_DISETUJUI" : "BB_MUTASI_DITOLAK", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { perkaraId: m.barangBukti.perkaraId, urutan: m.urutan, tujuan: m.tujuan, catatan } });
  await kirimNotifikasi([m.dibuatOlehId], { jenis: "BB_PERSETUJUAN", judul: `${TUJUAN[m.tujuan].nama} barang bukti ${m.barangBukti.label} ${setuju ? "disetujui" : "ditolak"}`, isi: m.barangBukti.perkara.nomorLp, tautan: `/perkara/${m.barangBukti.perkaraId}/barang-bukti/${m.barangBuktiId}` });
}

export async function batalkanMutasi(p: Pengguna, mutasiId: string) {
  const m = await db.mutasiBarangBukti.findUnique({ where: { id: mutasiId } });
  if (!m || (m.status !== "MENUNGGU_PENERIMA" && m.status !== "MENUNGGU_PERSETUJUAN")) throw new GalatBb("Tidak ada mutasi yang dapat dibatalkan");
  if (m.dibuatOlehId !== p.id) throw new GalatBb("Hanya pengaju yang dapat membatalkan");
  await db.mutasiBarangBukti.update({ where: { id: mutasiId }, data: { status: "DIBATALKAN" } });
  await catatAudit({ aksi: "BB_MUTASI_DIBATALKAN", penggunaId: p.id, objekJenis: "BarangBukti", objekId: m.barangBuktiId, detail: { urutan: m.urutan } });
}

// ───────────── Tampilan & peringatan ─────────────

export async function daftarBb(perkaraId: string) {
  return db.barangBukti.findMany({ where: { perkaraId }, include: { kategori: true, pihakAsal: true, mutasi: { orderBy: { urutan: "asc" } } }, orderBy: { nomor: "asc" } });
}

/** BB-05: pengingat batas tindak lanjut barang khusus (mis. mudah rusak) yang masih dalam penguasaan. */
export async function pindaiBarangBukti(kini = new Date()) {
  const daftar = await db.barangBukti.findMany({ where: { status: "DISITA", kategori: { batasHari: { not: null } } }, include: { kategori: true, perkara: true } });
  let n = 0;
  for (const bb of daftar) {
    const batas = new Date(bb.disitaPada.getTime() + bb.kategori.batasHari! * 86_400_000);
    const s = sisaHari(batas, kini);
    const ambang = s < 0 ? "LEWAT" : s <= 1 ? "H-1" : null;
    if (!ambang) continue;
    n += await kirimNotifikasi(await unitDanAtasan(bb.perkara.unitId), {
      jenis: "BB_KHUSUS_BATAS", judul: `${ambang === "LEWAT" ? "Lewat batas" : "H-1 batas"} tindak lanjut ${bb.kategori.nama.toLowerCase()} ${bb.label} — ${bb.perkara.nomorLp}`,
      isi: bb.kategori.panduan ?? "", tautan: `/perkara/${bb.perkaraId}/barang-bukti/${bb.id}`, kunci: `bb:${bb.id}:${ambang}`,
    });
  }
  return n;
}
