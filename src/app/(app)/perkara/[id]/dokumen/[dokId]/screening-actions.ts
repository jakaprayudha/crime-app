"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { wajibLogin } from "@/lib/sesi";
import { pesanGalat, type HasilAksi } from "@/lib/form";
import { analisisAiVersi, GalatScreening, screeningUlang, terimaSaran, terimaSemua, tolakSaran } from "@/lib/otomasi/screening";
import { modeAi } from "@/lib/otomasi/ai";
import { GalatBerkas } from "@/lib/berkas/matriks";

async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<string>): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const pesan = await fn(p);
    const perkaraId = String(f.get("perkaraId"));
    revalidatePath(`/perkara/${perkaraId}/dokumen/${String(f.get("dokumenId"))}`);
    revalidatePath(`/perkara/${perkaraId}/kelengkapan`);
    revalidatePath(`/perkara/${perkaraId}/rtls`);
    return { ok: true, pesan };
  } catch (e) {
    if (!(e instanceof GalatScreening || e instanceof GalatBerkas)) console.error(e);
    return { galat: pesanGalat(e) };
  }
}

export const terimaSaranAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => { await terimaSaran(p, String(f.get("saranId"))); return "Saran diterima — BAP ditautkan ke matriks unsur."; });

export const tolakSaranAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => { await tolakSaran(p, String(f.get("saranId"))); return "Saran ditolak."; });

export const terimaSemuaAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => `${await terimaSemua(p, String(f.get("dokumenId")))} saran diterima dan ditautkan ke matriks unsur.`);

export const screeningUlangAksi = async (_: HasilAksi, f: FormData) =>
  jalankan(f, async (p) => {
    const dokumenId = String(f.get("dokumenId"));
    const h = await screeningUlang(p, dokumenId);
    if (modeAi() === "NONAKTIF") return `Screening selesai: ${h.kuat} saran kuat, ${h.saran - h.kuat} indikasi lemah.`;
    // Analisis AI bisa makan waktu → jalankan setelah respons; panel memuat ulang sendiri sampai selesai
    const versiId = h.versiId;
    after(() => analisisAiVersi(versiId, { olehId: p.id }).catch((e) => console.error("analisis AI", e)));
    return `Screening kamus selesai (${h.kuat} saran kuat). Analisis AI berjalan — hasilnya muncul otomatis di panel.`;
  });
