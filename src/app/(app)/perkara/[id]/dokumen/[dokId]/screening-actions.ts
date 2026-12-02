"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import { pesanGalat, type HasilAksi } from "@/lib/form";
import { GalatScreening, screeningUlang, terimaSaran, terimaSemua, tolakSaran } from "@/lib/otomasi/screening";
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
  jalankan(f, async (p) => { const h = await screeningUlang(p, String(f.get("dokumenId"))); return `Screening selesai: ${h.kuat} saran kuat, ${h.saran - h.kuat} indikasi lemah.`; });
