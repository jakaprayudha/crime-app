"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { ahliJawab, ahliMulaiPeriksa, ahliTerima, ahliUnggahBap, GalatAhli } from "@/lib/ahli/layanan";
import { prosesOcrVersi } from "@/lib/dokumen/layanan";

async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<unknown>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin(["AHLI"]);
    await fn(p);
    revalidatePath(`/portal-ahli/${f.get("permintaanId")}`);
    return { ok: true, pesan };
  } catch (e) {
    if (e instanceof GalatAhli) return { galat: e.message };
    console.error(e);
    return { galat: pesanGalat(e) };
  }
}
const s = (f: FormData, k: string) => String(f.get(k) ?? "");

export const terimaAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => ahliTerima(p, s(f, "permintaanId")), "Permintaan diterima");
export const periksaAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => ahliMulaiPeriksa(p, s(f, "permintaanId")), "Pemeriksaan bahan dimulai");
export const jawabAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => ahliJawab(p, s(f, "pertanyaanId"), s(f, "jawaban")), "Jawaban tersimpan");
export const bapAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => {
    const file = f.get("berkas");
    if (!(file instanceof File) || !file.size) throw new GalatAhli("Pilih file BAP Ahli (PDF)");
    const r = await ahliUnggahBap(p, s(f, "permintaanId"), { nama: file.name, isi: Buffer.from(await file.arrayBuffer()) }, f.get("pernyataan") === "on");
    after(() => prosesOcrVersi(r.versiId).catch(() => {}));
  }, "BAP Ahli terunggah. Terima kasih — permintaan selesai.");
