"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { GalatRtls } from "@/lib/rtls/layanan";
import { batalkan, buatPermintaan, GalatAhli, jadwalkan, kirimSurat, putuskanPermintaan, tambahBahan, tautkanBapPenyidik, tautkanJawabanKeEntri } from "@/lib/ahli/layanan";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatAhli || e instanceof GalatRtls) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}
async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<unknown>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await fn(p);
    revalidatePath(`/perkara/${f.get("perkaraId")}/ahli`, "layout");
    return { ok: true, pesan };
  } catch (e) {
    return tangani(e);
  }
}
const s = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function buatAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let input: unknown;
  try { input = JSON.parse(s(f, "payload")); } catch { return { galat: "Data formulir tidak terbaca" }; }
  return jalankan(f, (p) => buatPermintaan(p, s(f, "perkaraId"), input), "Permintaan Ahli diajukan — menunggu persetujuan atasan (tindakan RTLS ikut dibuat)");
}
export const putuskanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => putuskanPermintaan(p, s(f, "permintaanId"), s(f, "keputusan") === "setuju", s(f, "catatan")), "Keputusan tersimpan");
export const suratAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => kirimSurat(p, s(f, "permintaanId"), { nomorSurat: s(f, "nomorSurat"), dokumenSuratId: s(f, "dokumenSuratId") }), "Surat terkirim — Ahli dapat membuka bahan di portal");
export const bahanAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => { const v = s(f, "bahan"); return tambahBahan(p, s(f, "permintaanId"), v.startsWith("bb:") ? { barangBuktiId: v.slice(3) } : { dokumenId: v.replace(/^dok:/, "") || undefined }); }, "Bahan ditambahkan");
export const jadwalAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => jadwalkan(p, s(f, "permintaanId"), s(f, "waktu")), "Pemeriksaan Ahli dijadwalkan");
export const bapAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => tautkanBapPenyidik(p, s(f, "permintaanId"), s(f, "dokumenId")), "BAP Ahli ditautkan — matriks unsur & RTLS diperbarui");
export const entriAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => tautkanJawabanKeEntri(p, s(f, "pertanyaanId"), s(f, "entriId")), "Jawaban Ahli menjadi sumber entri kronologis");
export const batalAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => batalkan(p, s(f, "permintaanId"), s(f, "alasan")), "Permintaan dibatalkan");
