"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { deteksiKontradiksi, putuskanKontradiksi } from "@/lib/otomasi/kontradiksi";
import { ajukanSaran, rtlsDariGelar } from "@/lib/otomasi/saran";
import { finalkanResume, simpanDraf } from "@/lib/otomasi/resume";
import { bolehUbahPerkara } from "@/lib/akses";
import { db } from "@/lib/db";

async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<string | void>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await fn(p);
    revalidatePath(`/perkara/${f.get("perkaraId")}`, "layout");
    return { ok: true, pesan: r || pesan };
  } catch (e) {
    console.error(e);
    return { galat: pesanGalat(e) };
  }
}
const s = (f: FormData, k: string) => String(f.get(k) ?? "");

export const periksaKontradiksiAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => {
    const perkara = await db.perkara.findUniqueOrThrow({ where: { id: s(f, "perkaraId") } });
    if (!(await bolehUbahPerkara(p, perkara))) throw new Error("Anda tidak berwenang");
    const r = await deteksiKontradiksi(p, perkara.id);
    return `Pemeriksaan selesai: ${r.baru} kontradiksi baru, ${r.selesai} selesai otomatis, ${r.terbuka} terbuka.`;
  }, "");
export const putuskanKontradiksiAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, (p) => putuskanKontradiksi(p, s(f, "kontradiksiId"), s(f, "status") === "BUKAN_KONTRADIKSI" ? "BUKAN_KONTRADIKSI" : "DISELESAIKAN", s(f, "catatan")), "Keputusan tersimpan");
export const ajukanSaranAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => { const t = await ajukanSaran(p, s(f, "perkaraId"), s(f, "kode"), s(f, "pjId") || undefined); return `Tindakan #${t.nomor} diajukan — menunggu persetujuan atasan`; }, "");
export async function gelarAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  let input: unknown;
  try { input = JSON.parse(s(f, "payload")); } catch { return { galat: "Data formulir tidak terbaca" }; }
  return jalankan(f, async (p) => { const r = await rtlsDariGelar(p, s(f, "perkaraId"), input); return `${r.length} tindakan RTLS dibuat dari notulen gelar (#${r.map((t) => t.nomor).join(", #")}) — menunggu persetujuan atasan`; }, "");
}
export const drafOtomatisAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { const d = await simpanDraf(p, s(f, "perkaraId"), null); return `Draf otomatis versi ${d.versi} disusun — tinjau dan lengkapi sebelum difinalkan`; }, "");
export const simpanDrafAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { const d = await simpanDraf(p, s(f, "perkaraId"), s(f, "isi")); return `Draf versi ${d.versi} tersimpan`; }, "");
export const finalkanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { await finalkanResume(p, s(f, "drafId")); return "Resume difinalkan dan masuk berkas (bagian 9) — lanjutkan pemeriksaan formil"; }, "");
