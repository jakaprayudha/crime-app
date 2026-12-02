"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import { PERAN_TRIASE } from "@/lib/peran";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { konfirmasiTriase, putuskanPelimpahan } from "@/lib/penempatan/tempatkan";

export async function konfirmasiTriaseAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin(PERAN_TRIASE);
    const roomId = String(f.get("roomId") ?? "");
    if (!roomId) return { galat: "Pilih salah satu room usulan sistem" };
    const r = await konfirmasiTriase(p, String(f.get("perkaraId")), roomId, String(f.get("catatan") ?? "").trim());
    revalidatePath("/triase");
    return { ok: true, pesan: `Perkara ditempatkan di ${r.jalur}` };
  } catch (e) {
    return { galat: pesanGalat(e) };
  }
}

export async function putuskanPelimpahanAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin(PERAN_TRIASE);
    const setuju = f.get("keputusan") === "setuju";
    const r = await putuskanPelimpahan(p, String(f.get("penempatanId")), setuju, String(f.get("catatan") ?? "").trim());
    revalidatePath("/triase");
    return { ok: true, pesan: setuju && r ? `Perkara dilimpahkan ke ${r.jalur}` : "Usulan pelimpahan ditolak" };
  } catch (e) {
    return { galat: pesanGalat(e) };
  }
}
