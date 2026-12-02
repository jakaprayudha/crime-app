/** Membuat & mengubah perkara (fase 3). Room TIDAK pernah diinput: setelah disimpan, mesin penempatan berjalan. */
import { z } from "zod";
import type { Pengguna } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { rezimDariTempus } from "../hukum/tanggal";
import { jenisKelaminDariNik, nikValid, simpanNik, tanggalLahirDariNik } from "../nik";
import { analisisDanTempatkan, type HasilPenempatan } from "../penempatan/tempatkan";
import { versiUntukTempus } from "./pasal-dto";
import { versiPasalBerlaku } from "../hukum/versi";

const tanggal = z.string().min(1, "Tanggal wajib diisi").transform((s, ctx) => {
  const d = new Date(s.length === 10 ? s + "T00:00:00+07:00" : s.length === 16 ? s + ":00+07:00" : s);
  if (isNaN(d.getTime())) ctx.addIssue({ code: "custom", message: `Tanggal tidak valid: ${s}` });
  return d;
});
const opsional = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === "" || v === null ? undefined : v), s.optional());
const teks = (min: number, label: string) => z.string().trim().min(min, `${label} wajib diisi${min > 1 ? ` (min. ${min} karakter)` : ""}`);

export const skemaPihak = z
  .object({
    id: opsional(z.string()),
    kunci: z.string(), // kunci sementara dari formulir, untuk relasi pengurus
    peran: z.enum(["TERSANGKA", "KORBAN", "SAKSI", "PELAPOR"]),
    jenis: z.enum(["ORANG", "KORPORASI"]),
    nama: teks(2, "Nama pihak"),
    nik: opsional(z.string().trim().refine(nikValid, "NIK harus 16 digit dan memuat tanggal lahir yang sah")),
    tanggalLahir: opsional(tanggal),
    jenisKelamin: opsional(z.enum(["L", "P"])),
    alamat: opsional(z.string().trim()),
    pekerjaan: opsional(z.string().trim()),
    penyelenggaraNegara: z.boolean().default(false),
    korbanKekerasanSeksual: z.boolean().default(false),
    disabilitas: z.boolean().default(false),
    nomorIndukBerusaha: opsional(z.string().trim()),
    bentukBadan: opsional(z.string().trim()),
    pengurusDariKunci: opsional(z.string()),
  })
  .superRefine((p, ctx) => {
    if (p.jenis === "KORPORASI" && p.nik) ctx.addIssue({ code: "custom", message: `${p.nama}: korporasi tidak memiliki NIK` });
    if (p.jenis === "KORPORASI" && p.peran !== "TERSANGKA" && p.peran !== "KORBAN" && p.peran !== "PELAPOR") ctx.addIssue({ code: "custom", message: `${p.nama}: korporasi hanya bisa tersangka, korban, atau pelapor` });
    if (p.korbanKekerasanSeksual && p.peran !== "KORBAN") ctx.addIssue({ code: "custom", message: `${p.nama}: penanda kekerasan seksual hanya untuk korban` });
  });

export const skemaPasalPerkara = z.object({
  pasalId: z.string(),
  diterapkan: opsional(z.enum(["LAMA", "BARU"])),
  alasanPeralihan: opsional(z.string().trim()),
  juncto: opsional(z.string().trim()),
});

export const skemaPerkara = z.object({
  nomorLp: teks(5, "Nomor LP"),
  tanggalLp: tanggal,
  judul: teks(5, "Judul perkara"),
  uraian: teks(30, "Uraian singkat kejadian"),
  tempusMulai: tanggal,
  tempusSelesai: opsional(tanggal),
  tempusPerkiraan: z.boolean().default(false),
  locusAlamat: teks(5, "Alamat locus delicti"),
  locusKota: teks(2, "Kota/kabupaten"),
  locusProvinsi: teks(2, "Provinsi"),
  nilaiKerugian: opsional(z.string().regex(/^\d+$/, "Nilai kerugian berupa angka rupiah tanpa titik").transform(BigInt)),
  buktiElektronikUtama: z.boolean().default(false),
  indikasiAliranDana: z.boolean().default(false),
  pasal: z.array(skemaPasalPerkara).min(1, "Pilih minimal satu pasal"),
  pihak: z.array(skemaPihak).min(1, "Tambahkan minimal satu pihak (mis. pelapor)"),
});

export type InputPerkara = z.input<typeof skemaPerkara>;
type DataPerkara = z.output<typeof skemaPerkara>;

export class GalatValidasi extends Error {}

/** Validasi lintas-kolom yang butuh basis data: peralihan (B-02), keberlakuan UU, relasi pengurus. */
async function siapkanPasal(d: DataPerkara) {
  const rezim = rezimDariTempus(d.tempusMulai);
  const hasil: { pasalVersiId: string; pembandingVersiId: string | null; diterapkan: "LAMA" | "BARU" | null; alasanPeralihan: string | null; juncto: string | null; urutan: number }[] = [];
  for (const [i, x] of d.pasal.entries()) {
    const { pasal, versi } = await versiUntukTempus(x.pasalId, d.tempusMulai);
    if (pasal.uuKode === "KUHP_LAMA") throw new GalatValidasi("Pilih pasal KUHP baru; pasal KUHP lama ditampilkan berdampingan secara otomatis");
    if (pasal.uu.jenis === "KHUSUS" && pasal.uu.berlakuMulai > d.tempusMulai)
      throw new GalatValidasi(`${pasal.uu.singkatan} belum berlaku pada tempus delicti — tidak dapat diterapkan (asas legalitas)`);
    if (!versi) throw new GalatValidasi(`Pasal ${pasal.nomor} ${pasal.uu.singkatan} tidak punya versi yang berlaku pada tempus`);
    const label = `Pasal ${pasal.nomor} ${pasal.uu.singkatan}`;
    if (rezim === "PERALIHAN" && pasal.uuKode === "KUHP_BARU") {
      const pemetaan = await db.pemetaanPasal.findFirst({ where: { pasalBaruId: pasal.id, aktif: true } });
      const lama = pemetaan ? await versiPasalBerlaku(pemetaan.pasalLamaId, d.tempusMulai) : null;
      if (!x.alasanPeralihan || x.alasanPeralihan.length < 20)
        throw new GalatValidasi(`${label}: tempus sebelum 2 Januari 2026 — alasan pemilihan pasal (asas paling menguntungkan, Pasal 3 KUHP baru) wajib diisi, min. 20 karakter`);
      if (lama) {
        if (!x.diterapkan) throw new GalatValidasi(`${label}: pilih pasal yang diterapkan (KUHP lama atau baru)`);
        hasil.push({ pasalVersiId: x.diterapkan === "LAMA" ? lama.id : versi.id, pembandingVersiId: x.diterapkan === "LAMA" ? versi.id : lama.id, diterapkan: x.diterapkan, alasanPeralihan: x.alasanPeralihan, juncto: x.juncto ?? null, urutan: i });
      } else {
        hasil.push({ pasalVersiId: versi.id, pembandingVersiId: null, diterapkan: "BARU", alasanPeralihan: x.alasanPeralihan, juncto: x.juncto ?? null, urutan: i });
      }
    } else {
      hasil.push({ pasalVersiId: versi.id, pembandingVersiId: null, diterapkan: null, alasanPeralihan: null, juncto: x.juncto ?? null, urutan: i });
    }
  }
  const unik = new Set(hasil.map((h) => h.pasalVersiId));
  if (unik.size !== hasil.length) throw new GalatValidasi("Pasal yang sama dipilih lebih dari sekali");
  return { rezim, pasal: hasil };
}

function dataPihak(x: z.output<typeof skemaPihak>, i: number) {
  return {
    peran: x.peran, jenis: x.jenis, nama: x.nama, ...simpanNik(x.nik),
    tanggalLahir: x.tanggalLahir ?? (x.nik ? tanggalLahirDariNik(x.nik) : null),
    jenisKelamin: x.jenisKelamin ?? (x.nik ? jenisKelaminDariNik(x.nik) : null),
    alamat: x.alamat ?? null, pekerjaan: x.pekerjaan ?? null,
    penyelenggaraNegara: x.penyelenggaraNegara, korbanKekerasanSeksual: x.korbanKekerasanSeksual, disabilitas: x.disabilitas,
    nomorIndukBerusaha: x.nomorIndukBerusaha ?? null, bentukBadan: x.bentukBadan ?? null, urutan: i,
  };
}

/** Menyimpan pihak (upsert berdasarkan id) dan menautkan pengurus korporasi. */
async function simpanPihak(tx: Prisma.TransactionClient, perkaraId: string, daftar: z.output<typeof skemaPihak>[]) {
  const lama = await tx.pihak.findMany({ where: { perkaraId }, select: { id: true } });
  const dipertahankan = new Set(daftar.map((x) => x.id).filter(Boolean));
  await tx.pihak.deleteMany({ where: { perkaraId, id: { in: lama.map((l) => l.id).filter((id) => !dipertahankan.has(id)) } } });
  const idPerKunci = new Map<string, string>();
  for (const [i, x] of daftar.entries()) {
    const data = dataPihak(x, i);
    const r = x.id && lama.some((l) => l.id === x.id)
      ? await tx.pihak.update({ where: { id: x.id }, data: { ...data, pengurusDariId: null } })
      : await tx.pihak.create({ data: { ...data, perkaraId } });
    idPerKunci.set(x.kunci, r.id);
  }
  for (const x of daftar.filter((x) => x.pengurusDariKunci)) {
    const korporasi = daftar.find((k) => k.kunci === x.pengurusDariKunci);
    if (!korporasi || korporasi.jenis !== "KORPORASI" || x.jenis !== "ORANG") throw new GalatValidasi(`${x.nama}: pengurus harus orang dan merujuk ke pihak korporasi`);
    await tx.pihak.update({ where: { id: idPerKunci.get(x.kunci)! }, data: { pengurusDariId: idPerKunci.get(korporasi.kunci)! } });
  }
}

function urai(input: unknown): DataPerkara {
  const r = skemaPerkara.safeParse(input);
  if (!r.success) throw new GalatValidasi(r.error.issues.map((i) => i.message).slice(0, 3).join(" · "));
  if (r.data.tempusSelesai && r.data.tempusSelesai < r.data.tempusMulai) throw new GalatValidasi("Tempus selesai tidak boleh sebelum tempus mulai");
  if (r.data.tanggalLp < r.data.tempusMulai) throw new GalatValidasi("Tanggal LP tidak boleh sebelum tempus delicti");
  return r.data;
}

const kolomPerkara = (d: DataPerkara, rezim: "BARU" | "PERALIHAN") => ({
  nomorLp: d.nomorLp, tanggalLp: d.tanggalLp, judul: d.judul, uraian: d.uraian,
  tempusMulai: d.tempusMulai, tempusSelesai: d.tempusSelesai ?? null, tempusPerkiraan: d.tempusPerkiraan,
  locusAlamat: d.locusAlamat, locusKota: d.locusKota, locusProvinsi: d.locusProvinsi,
  nilaiKerugian: d.nilaiKerugian ?? null, buktiElektronikUtama: d.buktiElektronikUtama, indikasiAliranDana: d.indikasiAliranDana, rezimKuhp: rezim,
});

function tanganiUnik(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new GalatValidasi("Nomor LP sudah terdaftar");
  throw e;
}

export async function buatPerkara(p: Pengguna, input: unknown): Promise<{ perkaraId: string; penempatan: HasilPenempatan }> {
  if (p.peran !== "PENYIDIK" && p.peran !== "KANIT") throw new GalatValidasi("Hanya Penyidik atau Kanit yang dapat membuat perkara");
  if (!p.roomId) throw new GalatValidasi("Anda belum ditempatkan di satuan mana pun");
  const d = urai(input);
  const { rezim, pasal } = await siapkanPasal(d);
  const room = await db.room.findUniqueOrThrow({ where: { id: p.roomId } });
  const kesatuan = await db.room.findUniqueOrThrow({ where: { kode: room.kode.split(".")[0] } });

  const perkara = await db
    .$transaction(async (tx) => {
      const perkara = await tx.perkara.create({
        data: { ...kolomPerkara(d, rezim), kesatuanId: kesatuan.id, statusPenempatan: "TRIASE", dibuatOlehId: p.id, pasal: { create: pasal } },
      });
      await simpanPihak(tx, perkara.id, d.pihak);
      return perkara;
    })
    .catch(tanganiUnik);
  await catatAudit({ aksi: "PERKARA_DIBUAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkara.id, detail: { nomorLp: d.nomorLp, rezim } });
  const penempatan = await analisisDanTempatkan(perkara.id, "PERKARA_DIBUAT", p.id);
  return { perkaraId: perkara.id, penempatan };
}

export async function ubahPerkara(p: Pengguna, perkaraId: string, input: unknown): Promise<{ penempatan: HasilPenempatan }> {
  const lama = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!lama || !(await bolehUbahPerkara(p, lama))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "ubah perkara" } });
    throw new GalatValidasi("Anda tidak berwenang mengubah perkara ini");
  }
  const d = urai(input);
  // K-03: bila tempus sudah diturunkan dari kronologis, tempus di formulir diabaikan
  if (lama.tempusDariKronologis) {
    d.tempusMulai = lama.tempusMulai;
    d.tempusSelesai = lama.tempusSelesai ?? undefined;
  }
  const { rezim, pasal } = await siapkanPasal(d);
  const baru = { ...kolomPerkara(d, rezim), pasalPerluDitinjau: false, catatanTinjau: null };
  const berubah = (Object.keys(baru) as (keyof typeof baru)[]).filter((k) => String(baru[k]) !== String(lama[k]));
  if (d.tanggalLp < d.tempusMulai) throw new GalatValidasi("Tanggal LP tidak boleh sebelum tempus delicti");
  await db
    .$transaction(async (tx) => {
      await tx.perkara.update({ where: { id: perkaraId }, data: baru });
      await tx.perkaraPasal.deleteMany({ where: { perkaraId } });
      await tx.perkaraPasal.createMany({ data: pasal.map((x) => ({ ...x, perkaraId })) });
      await simpanPihak(tx, perkaraId, d.pihak);
    })
    .catch(tanganiUnik);
  await catatAudit({ aksi: "PERKARA_DIUBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { kolom: berubah, jumlahPasal: pasal.length, jumlahPihak: d.pihak.length } });
  const penempatan = await analisisDanTempatkan(perkaraId, "PERKARA_DIUBAH", p.id);
  return { penempatan };
}
