"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { batalkanMutasi, GalatBb, hakBb, mutasi, putuskanMutasi, registrasi, tambahFoto, terima, unggahSalinan, verifikasiHash, type BerkasMasuk } from "@/lib/barang-bukti/layanan";
import { db } from "@/lib/db";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatBb) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}
async function file(f: FormData, nama: string): Promise<BerkasMasuk | null> {
  const x = f.get(nama);
  return x instanceof File && x.size ? { nama: x.name, isi: Buffer.from(await x.arrayBuffer()) } : null;
}
const segarkan = (f: FormData) => {
  revalidatePath(`/perkara/${f.get("perkaraId")}/barang-bukti`);
  if (f.get("bbId")) revalidatePath(`/perkara/${f.get("perkaraId")}/barang-bukti/${f.get("bbId")}`);
  revalidatePath(`/perkara/${f.get("perkaraId")}/kelengkapan`);
};
const ambil = (f: FormData, ...k: string[]) => Object.fromEntries(k.map((x) => [x, f.get(x)]));

async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<unknown>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await fn(p);
    segarkan(f);
    return { ok: true, pesan };
  } catch (e) {
    return tangani(e);
  }
}

export const registrasiAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => registrasi(p, String(f.get("perkaraId")), ambil(f, "nama", "kategoriKode", "jumlah", "ciri", "pihakAsalId", "disitaPada", "dokumenSitaId", "dokumenIzinId", "lokasiSimpan", "penangananKhusus", "hashAkuisisi", "algoritmaHash"), await file(f, "salinan")), "Barang bukti terdaftar — cetak labelnya");
export const fotoAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => { const x = await file(f, "foto"); if (!x) throw new GalatBb("Pilih foto"); return tambahFoto(p, String(f.get("bbId")), x); }, "Foto tersimpan");
export const salinanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => { const x = await file(f, "salinan"); if (!x) throw new GalatBb("Pilih file salinan forensik"); return unggahSalinan(p, String(f.get("bbId")), x); }, "Salinan forensik tersimpan, hash cocok");
export const mutasiAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => mutasi(p, String(f.get("bbId")), ambil(f, "tujuan", "keId", "keLuar", "lokasi", "dokumenId", "catatan", "label")), "Serah terima tercatat");
export const terimaAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => terima(p, String(f.get("mutasiId")), String(f.get("label") ?? "")), "Barang bukti diterima — rantai penguasaan diperbarui");
export const putuskanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => putuskanMutasi(p, String(f.get("mutasiId")), f.get("keputusan") === "setuju", String(f.get("catatan") ?? "")), "Keputusan tersimpan");
export const batalAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => batalkanMutasi(p, String(f.get("mutasiId"))), "Mutasi dibatalkan");
export const verifikasiAksi = async (_: HasilAksi, f: FormData): Promise<HasilAksi> => {
  try {
    const p = await wajibLogin();
    const bb = await db.barangBukti.findUnique({ where: { id: String(f.get("bbId")) } });
    if (!bb || !(await hakBb(p, bb.perkaraId)).perkara) return { galat: "Barang bukti tidak ditemukan" };
    const v = await verifikasiHash(bb, p.id, "verifikasi manual");
    segarkan(f);
    return v.hasil === "COCOK" ? { ok: true, pesan: "Hash cocok — salinan forensik utuh" } : { galat: v.hasil === "TIDAK_DI_SISTEM" ? "Salinan tidak disimpan di sistem" : "HASH TIDAK COCOK — kejadian dicatat dan dilaporkan" };
  } catch (e) {
    return tangani(e);
  }
};

/** Halaman pindai manual: ketik label → buka halaman barang bukti. */
export async function cariLabelAksi(f: FormData) {
  await wajibLogin();
  const label = String(f.get("label") ?? "").trim().toUpperCase();
  redirect(`/bb/${encodeURIComponent(label || "-")}`);
}
