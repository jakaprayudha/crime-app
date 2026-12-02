"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { abaikanPesan, kirimKeInstansi, simulasikanBalasan, tandaTanganiDokumen, terapkanPesan, verifikasiNik, type Instansi } from "@/lib/integrasi/layanan";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<string | void>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await fn(p);
    revalidatePath(`/perkara/${f.get("perkaraId")}`, "layout");
    return { ok: true, pesan: r || pesan };
  } catch (e) {
    return { galat: pesanGalat(e) };
  }
}
export const nikAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { const r = await verifikasiNik(p, s(f, "pihakId")); return `Dukcapil: ${r.hasil.replace("_", " ").toLowerCase()}`; }, "");
export const tteAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { const r = await tandaTanganiDokumen(p, s(f, "dokumenId")); return `Ditandatangani elektronik (${r.referensi})`; }, "");
export const kirimAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => {
  const [instansi, jenis] = s(f, "kiriman").split(":");
  const r = await kirimKeInstansi(p, s(f, "perkaraId"), instansi as Instansi, jenis, s(f, "objekId") || null);
  return `Terkirim — referensi ${r.balasan.referensi}`;
}, "");
export const terapkanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { await terapkanPesan(p, s(f, "pesanId")); }, "Data masuk diterapkan ke perkara");
export const abaikanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => abaikanPesan(p, s(f, "pesanId"), s(f, "alasan")), "Pesan diabaikan");
export const simulasiAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { await simulasikanBalasan(p, s(f, "pesanId")); }, "Balasan simulasi diterima — periksa dan terapkan");
