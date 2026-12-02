"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { ajukanAbaikan, ajukanPerpanjangan, bebaskan, catatTahanan, GalatTahanan, putuskanAbaikan, putuskanPengajuan, tambahTahap } from "@/lib/tahanan/layanan";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatTahanan) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}
const segarkan = (id: unknown) => { revalidatePath(`/perkara/${id}/tahanan`); revalidatePath(`/perkara/${id}/kelengkapan`); };
const ambil = (f: FormData, ...k: string[]) => Object.fromEntries(k.map((x) => [x, f.get(x)]));

async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<unknown>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await fn(p);
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan };
  } catch (e) {
    return tangani(e);
  }
}

export const catatAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => catatTahanan(p, String(f.get("perkaraId")), ambil(f, "pihakId", "kode", "mulai", "jenisTahanan", "lokasi", "dokumenId", "alasanSyarat")), "Penangkapan/penahanan tercatat — penghitung masa tahanan aktif");
export const tahapAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => tambahTahap(p, String(f.get("tahananId")), ambil(f, "kode", "mulai", "jenisTahanan", "lokasi", "dokumenId", "alasanSyarat")), "Tahap tahanan tercatat");
export const ajukanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => ajukanPerpanjangan(p, String(f.get("tahananId")), ambil(f, "kode", "nomorSurat", "tanggal", "alasan")), "Pengajuan perpanjangan tercatat — unduh suratnya dari templat");
export const keputusanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => putuskanPengajuan(p, String(f.get("pengajuanId")), {
    dikabulkan: f.get("keputusan") === "DIKABULKAN", nomorKeputusan: String(f.get("nomorKeputusan") ?? ""), tanggalKeputusan: String(f.get("tanggalKeputusan") ?? ""),
    dokumenId: String(f.get("dokumenId") ?? "") || undefined, catatan: String(f.get("catatan") ?? ""),
  }), "Keputusan perpanjangan tercatat");
export const bebasAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => bebaskan(p, String(f.get("tahananId")), ambil(f, "alasan", "waktu", "dokumenId", "catatan")), "Pembebasan tercatat");
export const abaikanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => ajukanAbaikan(p, String(f.get("tahananId")), ambil(f, "kode", "dokumenId", "nomorKeputusan", "tanggalKeputusan", "alasan")), "Koreksi diajukan — menunggu persetujuan atasan");
export const putuskanAbaikanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => putuskanAbaikan(p, String(f.get("tahananId")), f.get("keputusan") === "setuju", String(f.get("catatan") ?? "")), "Keputusan koreksi tersimpan");
