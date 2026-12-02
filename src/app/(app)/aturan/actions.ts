"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma, type JenisSinyal } from "@prisma/client";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { wajibLogin } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM } from "@/lib/peran";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { ambilForm, hariIniWib, skemaIsiVersiPasal, tanggalWib } from "@/lib/hukum/form";
import { urutanDariNomor } from "@/lib/hukum/versi";

const kelola = () => wajibLogin(PERAN_KELOLA_HUKUM);

/** Menjalankan aksi dan mengubah galat menjadi pesan formulir. */
async function jalan(fn: () => Promise<HasilAksi | void>): Promise<HasilAksi> {
  try {
    return (await fn()) ?? { ok: true, pesan: "Tersimpan" };
  } catch (e) {
    if (e instanceof Error && e.message === "NEXT_REDIRECT") throw e;
    if (typeof e === "object" && e && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { galat: "Data dengan kunci yang sama sudah ada" };
    return { galat: pesanGalat(e) };
  }
}

function tanggalTerbit(s: unknown, bolehLampau: boolean) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("Tanggal mulai berlaku wajib diisi");
  const t = tanggalWib(s);
  if (!bolehLampau && t < hariIniWib()) throw new Error("Tanggal mulai berlaku tidak boleh di masa lalu (perubahan tidak boleh berlaku surut)");
  return t;
}

function uraiVersi(f: FormData) {
  const r = skemaIsiVersiPasal.safeParse(ambilForm(f));
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

// ── Undang-undang ──
export async function tambahUU(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const d = z.object({
      kode: z.string().trim().regex(/^[A-Z0-9_]+$/, "Kode: huruf besar/angka/garis bawah"),
      nama: z.string().trim().min(3), singkatan: z.string().trim().min(2), nomor: z.string().trim().min(3),
      jenis: z.enum(["KUHP", "KHUSUS"]), berlakuMulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(tanggalWib),
    }).safeParse(ambilForm(f));
    if (!d.success) throw new Error("Isian UU belum lengkap: " + d.error.issues[0].path.join("."));
    await db.undangUndang.create({ data: d.data });
    await catatAudit({ aksi: "UU_DITAMBAHKAN", penggunaId: p.id, objekJenis: "UndangUndang", objekId: d.data.kode });
    revalidatePath("/aturan");
    return { ok: true, pesan: `${d.data.singkatan} ditambahkan` };
  });
}

// ── Pasal & versi ──
export async function tambahPasal(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let id = "";
  const h = await jalan(async () => {
    const p = await kelola();
    const uuKode = String(f.get("uuKode") ?? "");
    const nomor = String(f.get("nomor") ?? "").trim();
    if (!nomor) throw new Error("Nomor pasal wajib diisi");
    if (!(await db.undangUndang.findUnique({ where: { kode: uuKode } }))) throw new Error("UU tidak dikenal");
    const { unsur, ...v } = uraiVersi(f);
    const pasal = await db.pasal.create({
      data: { uuKode, nomor, urutan: urutanDariNomor(nomor), versi: { create: { ...v, versi: 1, status: "DRAF", dibuatOlehId: p.id, unsur: { create: unsur.map((teks, i) => ({ urutan: i + 1, teks })) } } } },
    });
    await catatAudit({ aksi: "PASAL_DITAMBAHKAN", penggunaId: p.id, objekJenis: "Pasal", objekId: pasal.id, detail: { uuKode, nomor } });
    id = pasal.id;
  });
  if (id) redirect(`/aturan/pasal/${id}`);
  return h;
}

export async function buatDrafPasal(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let tujuan = "";
  const h = await jalan(async () => {
    const p = await kelola();
    const pasalId = String(f.get("pasalId"));
    if (await db.pasalVersi.findFirst({ where: { pasalId, status: "DRAF" } })) throw new Error("Masih ada draf yang belum diterbitkan untuk pasal ini");
    const sumber = await db.pasalVersi.findFirst({ where: { pasalId }, orderBy: { versi: "desc" }, include: { unsur: { orderBy: { urutan: "asc" } } } });
    if (!sumber) throw new Error("Pasal tidak ditemukan");
    const { id: _id, versi, status: _s, diterbitkanOlehId: _a, diterbitkanPada: _b, dibuatPada: _c, unsur, pasalId: _p, ...isi } = sumber;
    const draf = await db.pasalVersi.create({
      data: { ...isi, pasalId, versi: versi + 1, status: "DRAF", berlakuMulai: hariIniWib(), dibuatOlehId: p.id, unsur: { create: unsur.map((u) => ({ urutan: u.urutan, teks: u.teks })) } },
    });
    await catatAudit({ aksi: "DRAF_PASAL_DIBUAT", penggunaId: p.id, objekJenis: "PasalVersi", objekId: draf.id, detail: { dariVersi: versi } });
    tujuan = `/aturan/pasal/${pasalId}?versi=${draf.id}`;
  });
  if (tujuan) redirect(tujuan);
  return h;
}

export async function simpanDrafPasal(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const versiId = String(f.get("versiId"));
    const v = await db.pasalVersi.findUnique({ where: { id: versiId } });
    if (!v || v.status !== "DRAF") throw new Error("Hanya draf yang dapat diubah; versi terbit bersifat tetap");
    const { unsur, ...isi } = uraiVersi(f);
    await db.$transaction([
      db.unsurPasal.deleteMany({ where: { versiId } }),
      db.pasalVersi.update({ where: { id: versiId }, data: { ...isi, unsur: { create: unsur.map((teks, i) => ({ urutan: i + 1, teks })) } } }),
    ]);
    await catatAudit({ aksi: "DRAF_PASAL_DIUBAH", penggunaId: p.id, objekJenis: "PasalVersi", objekId: versiId });
    revalidatePath(`/aturan/pasal/${v.pasalId}`);
    return { ok: true, pesan: "Draf tersimpan" };
  });
}

export async function terbitkanPasal(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const v = await db.pasalVersi.findUnique({ where: { id: String(f.get("versiId")) }, include: { _count: { select: { unsur: true } } } });
    if (!v || v.status !== "DRAF") throw new Error("Versi bukan draf");
    if (!v._count.unsur) throw new Error("Draf belum memiliki unsur");
    const sudahAdaTerbit = await db.pasalVersi.count({ where: { pasalId: v.pasalId, status: "TERBIT" } });
    const berlakuMulai = tanggalTerbit(f.get("berlakuMulai"), !sudahAdaTerbit);
    await db.pasalVersi.update({ where: { id: v.id }, data: { status: "TERBIT", berlakuMulai, diterbitkanOlehId: p.id, diterbitkanPada: new Date() } });
    await catatAudit({ aksi: "PASAL_DITERBITKAN", penggunaId: p.id, objekJenis: "PasalVersi", objekId: v.id, detail: { versi: v.versi, berlakuMulai: berlakuMulai.toISOString() } });
    revalidatePath(`/aturan/pasal/${v.pasalId}`);
    return { ok: true, pesan: `Versi ${v.versi} diterbitkan` };
  });
}

export async function hapusDrafPasal(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let tujuan = "";
  const h = await jalan(async () => {
    const p = await kelola();
    const v = await db.pasalVersi.findUnique({ where: { id: String(f.get("versiId")) } });
    if (!v || v.status !== "DRAF") throw new Error("Hanya draf yang dapat dihapus");
    await db.pasalVersi.delete({ where: { id: v.id } });
    const sisa = await db.pasalVersi.count({ where: { pasalId: v.pasalId } });
    if (!sisa) await db.pasal.delete({ where: { id: v.pasalId } });
    await catatAudit({ aksi: "DRAF_PASAL_DIHAPUS", penggunaId: p.id, objekJenis: "PasalVersi", objekId: v.id });
    tujuan = sisa ? `/aturan/pasal/${v.pasalId}` : "/aturan/pasal";
  });
  if (tujuan) redirect(tujuan);
  return h;
}

// ── Pemetaan lama → baru ──
export async function tambahPemetaan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const lama = await db.pasal.findUnique({ where: { id: String(f.get("pasalLamaId")) } });
    const baru = await db.pasal.findUnique({ where: { id: String(f.get("pasalBaruId")) } });
    if (lama?.uuKode !== "KUHP_LAMA" || baru?.uuKode !== "KUHP_BARU") throw new Error("Pemetaan harus dari pasal KUHP lama ke pasal KUHP baru");
    const m = await db.pemetaanPasal.upsert({
      where: { pasalLamaId_pasalBaruId: { pasalLamaId: lama.id, pasalBaruId: baru.id } },
      update: { aktif: true, catatan: String(f.get("catatan") ?? "") || null },
      create: { pasalLamaId: lama.id, pasalBaruId: baru.id, catatan: String(f.get("catatan") ?? "") || null },
    });
    await catatAudit({ aksi: "PEMETAAN_DITAMBAHKAN", penggunaId: p.id, objekJenis: "PemetaanPasal", objekId: m.id, detail: { lama: lama.nomor, baru: baru.nomor } });
    revalidatePath("/aturan/pemetaan");
    return { ok: true, pesan: `Pasal ${lama.nomor} → ${baru.nomor} tersimpan` };
  });
}

export async function ubahStatusPemetaan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const aktif = f.get("aktif") === "true";
    const m = await db.pemetaanPasal.update({ where: { id: String(f.get("id")) }, data: { aktif } });
    await catatAudit({ aksi: aktif ? "PEMETAAN_DIAKTIFKAN" : "PEMETAAN_DINONAKTIFKAN", penggunaId: p.id, objekJenis: "PemetaanPasal", objekId: m.id });
    revalidatePath("/aturan/pemetaan");
  });
}

// ── Kategori denda ──
export async function buatDrafDenda(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    if (await db.setKategoriDenda.findFirst({ where: { status: "DRAF" } })) throw new Error("Masih ada draf kategori denda");
    const nominal = Array.from({ length: 8 }, (_, i) => String(f.get(`k${i + 1}`) ?? "").replace(/\D/g, ""));
    if (nominal.some((n) => !n)) throw new Error("Nominal kategori I–VIII wajib diisi semua");
    const nilai = nominal.map(BigInt);
    if (nilai.some((n, i) => i > 0 && n <= nilai[i - 1])) throw new Error("Nominal harus naik dari kategori I ke VIII");
    const dasarHukum = String(f.get("dasarHukum") ?? "").trim();
    if (!dasarHukum) throw new Error("Dasar hukum wajib diisi");
    const versi = ((await db.setKategoriDenda.aggregate({ _max: { versi: true } }))._max.versi ?? 0) + 1;
    await db.setKategoriDenda.create({ data: { versi, nominal: nilai, dasarHukum, berlakuMulai: tanggalTerbit(f.get("berlakuMulai"), false), dibuatOlehId: p.id } });
    await catatAudit({ aksi: "DRAF_DENDA_DIBUAT", penggunaId: p.id, objekJenis: "SetKategoriDenda", objekId: String(versi) });
    revalidatePath("/aturan/denda");
    return { ok: true, pesan: `Draf versi ${versi} dibuat` };
  });
}

export async function terbitkanDenda(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const s = await db.setKategoriDenda.findUnique({ where: { id: String(f.get("id")) } });
    if (!s || s.status !== "DRAF") throw new Error("Bukan draf");
    const berlakuMulai = tanggalTerbit(f.get("berlakuMulai"), false);
    await db.setKategoriDenda.update({ where: { id: s.id }, data: { status: "TERBIT", berlakuMulai, diterbitkanOlehId: p.id, diterbitkanPada: new Date() } });
    await catatAudit({ aksi: "DENDA_DITERBITKAN", penggunaId: p.id, objekJenis: "SetKategoriDenda", objekId: s.id, detail: { versi: s.versi } });
    revalidatePath("/aturan/denda");
    return { ok: true, pesan: `Versi ${s.versi} diterbitkan` };
  });
}

export async function hapusDrafDenda(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const r = await db.setKategoriDenda.deleteMany({ where: { id: String(f.get("id")), status: "DRAF" } });
    if (!r.count) throw new Error("Hanya draf yang dapat dihapus");
    await catatAudit({ aksi: "DRAF_DENDA_DIHAPUS", penggunaId: p.id, objekJenis: "SetKategoriDenda", objekId: String(f.get("id")) });
    revalidatePath("/aturan/denda");
  });
}

// ── Aturan penempatan (RM-12) ──
async function drafAturan(setId: string) {
  const s = await db.setAturanPenempatan.findUnique({ where: { id: setId } });
  if (!s || s.status !== "DRAF") throw new Error("Hanya draf yang dapat diubah; versi terbit bersifat tetap");
  return s;
}

export async function buatDrafAturan(_: HasilAksi, _f: FormData): Promise<HasilAksi> {
  let tujuan = "";
  const h = await jalan(async () => {
    const p = await kelola();
    const ada = await db.setAturanPenempatan.findFirst({ where: { status: "DRAF" } });
    if (ada) { tujuan = `/aturan/penempatan/${ada.id}`; return; }
    const sumber = await db.setAturanPenempatan.findFirst({ where: { status: "TERBIT" }, orderBy: { versi: "desc" }, include: { aturan: true } });
    if (!sumber) throw new Error("Belum ada versi terbit untuk disalin");
    const versi = ((await db.setAturanPenempatan.aggregate({ _max: { versi: true } }))._max.versi ?? 0) + 1;
    const draf = await db.setAturanPenempatan.create({
      data: {
        versi, status: "DRAF", skorCukup: sumber.skorCukup, ambangKeyakinan: sumber.ambangKeyakinan, skorPendukungMin: sumber.skorPendukungMin, dibuatOlehId: p.id,
        catatan: `Disalin dari versi ${sumber.versi}`,
        aturan: { create: sumber.aturan.map(({ jenisSinyal, nilai, jenisRoom, peranRoom, bobot, keterangan }) => ({ jenisSinyal, nilai, jenisRoom, peranRoom, bobot, keterangan })) },
      },
    });
    await catatAudit({ aksi: "DRAF_ATURAN_PENEMPATAN_DIBUAT", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: draf.id, detail: { dariVersi: sumber.versi } });
    tujuan = `/aturan/penempatan/${draf.id}`;
  });
  if (tujuan) redirect(tujuan);
  return h;
}

export async function simpanParamAturan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const s = await drafAturan(String(f.get("setId")));
    const d = z.object({
      skorCukup: z.coerce.number().int().min(1), ambangKeyakinan: z.coerce.number().min(0).max(1), skorPendukungMin: z.coerce.number().int().min(1),
      catatan: z.string().trim().transform((x) => x || null),
    }).safeParse(ambilForm(f));
    if (!d.success) throw new Error("Parameter tidak valid: " + d.error.issues[0].path.join("."));
    await db.setAturanPenempatan.update({ where: { id: s.id }, data: d.data });
    await catatAudit({ aksi: "DRAF_ATURAN_PENEMPATAN_DIUBAH", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: s.id, detail: { parameter: { ...d.data } } });
    revalidatePath(`/aturan/penempatan/${s.id}`);
    return { ok: true, pesan: "Parameter tersimpan" };
  });
}

const SINYAL_BERNILAI: JenisSinyal[] = ["UU", "PASAL", "KATA_KUNCI", "KERUGIAN_MIN"];

export async function tambahAturan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const s = await drafAturan(String(f.get("setId")));
    const d = z.object({
      jenisSinyal: z.enum(["UU", "PASAL", "KATA_KUNCI", "BUKTI_ELEKTRONIK", "PIHAK_ANAK", "KORBAN_KEKERASAN_SEKSUAL", "PENYELENGGARA_NEGARA", "TERSANGKA_KORPORASI", "ALIRAN_DANA", "KERUGIAN_MIN"]),
      nilai: z.string().trim(), jenisRoom: z.string(), peranRoom: z.enum(["UTAMA", "PENDUKUNG"]),
      bobot: z.coerce.number().int().min(1).max(200), keterangan: z.string().trim().transform((x) => x || null),
    }).safeParse(ambilForm(f));
    if (!d.success) throw new Error("Aturan tidak valid: " + d.error.issues[0].path.join("."));
    const a = d.data;
    if (SINYAL_BERNILAI.includes(a.jenisSinyal) && !a.nilai) throw new Error("Nilai wajib diisi untuk sinyal ini");
    if (a.jenisSinyal === "UU" && !(await db.undangUndang.findUnique({ where: { kode: a.nilai } }))) throw new Error(`Kode UU ${a.nilai} tidak dikenal`);
    if (a.jenisSinyal === "PASAL") {
      const [uu, ...n] = a.nilai.split(":");
      if (!(await db.pasal.findUnique({ where: { uuKode_nomor: { uuKode: uu, nomor: n.join(":") } } }))) throw new Error("Format PASAL: KODE_UU:nomor, mis. KUHP_BARU:476 — pasal tidak ditemukan");
    }
    if (a.jenisSinyal === "KERUGIAN_MIN" && !/^\d+$/.test(a.nilai)) throw new Error("Nilai kerugian berupa angka rupiah");
    if (!(await db.konfigurasiJenisRoom.findUnique({ where: { kode: a.jenisRoom } }))) throw new Error("Jenis room tidak dikenal");
    if (!SINYAL_BERNILAI.includes(a.jenisSinyal)) a.nilai = "";
    await db.aturanPenempatan.create({ data: { ...a, setId: s.id } });
    await catatAudit({ aksi: "ATURAN_PENEMPATAN_DITAMBAHKAN", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: s.id, detail: { ...a } });
    revalidatePath(`/aturan/penempatan/${s.id}`);
    return { ok: true, pesan: "Aturan ditambahkan" };
  });
}

export async function hapusAturan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const a = await db.aturanPenempatan.findUnique({ where: { id: String(f.get("id")) } });
    if (!a) throw new Error("Aturan tidak ditemukan");
    await drafAturan(a.setId);
    await db.aturanPenempatan.delete({ where: { id: a.id } });
    await catatAudit({ aksi: "ATURAN_PENEMPATAN_DIHAPUS", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: a.setId, detail: { jenisSinyal: a.jenisSinyal, nilai: a.nilai, jenisRoom: a.jenisRoom, bobot: a.bobot } });
    revalidatePath(`/aturan/penempatan/${a.setId}`);
  });
}

export async function terbitkanAturan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  return jalan(async () => {
    const p = await kelola();
    const s = await drafAturan(String(f.get("setId")));
    if (!(await db.aturanPenempatan.count({ where: { setId: s.id } }))) throw new Error("Draf belum berisi aturan");
    const berlakuMulai = tanggalTerbit(f.get("berlakuMulai"), false);
    await db.setAturanPenempatan.update({ where: { id: s.id }, data: { status: "TERBIT", berlakuMulai, diterbitkanOlehId: p.id, diterbitkanPada: new Date() } });
    await catatAudit({ aksi: "ATURAN_PENEMPATAN_DITERBITKAN", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: s.id, detail: { versi: s.versi, berlakuMulai: berlakuMulai.toISOString() } });
    revalidatePath("/aturan/penempatan");
    return { ok: true, pesan: `Versi ${s.versi} diterbitkan, berlaku ${berlakuMulai.toLocaleDateString("id-ID")}` };
  });
}

export async function hapusDrafAturan(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let ok = false;
  const h = await jalan(async () => {
    const p = await kelola();
    const s = await drafAturan(String(f.get("setId")));
    await db.setAturanPenempatan.delete({ where: { id: s.id } });
    await catatAudit({ aksi: "DRAF_ATURAN_PENEMPATAN_DIHAPUS", penggunaId: p.id, objekJenis: "SetAturanPenempatan", objekId: s.id });
    ok = true;
  });
  if (ok) redirect("/aturan/penempatan");
  return h;
}
