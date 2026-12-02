"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { GalatKronologis, hapusEntri, simpanEntri, tandaiBertentangan } from "@/lib/kronologis/layanan";

const KET = { BELUM_DIDUKUNG: "belum didukung bukti", SATU_SUMBER: "didukung satu sumber", DIKONFIRMASI: "dikonfirmasi ≥ 2 sumber", BERTENTANGAN: "bertentangan" } as const;

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatKronologis) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}

export async function simpanEntriAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const perkaraId = String(f.get("perkaraId"));
    const entriId = String(f.get("entriId") ?? "") || undefined;
    let input: unknown;
    try { input = JSON.parse(String(f.get("payload") ?? "")); } catch { return { galat: "Data formulir tidak terbaca" }; }
    const r = await simpanEntri(p, perkaraId, input, entriId);
    revalidatePath(`/perkara/${perkaraId}/kronologis`);
    const kontra = r.kontradiksiBaru ? ` ⚠ ${r.kontradiksiBaru} kontradiksi terdeteksi — entri ditandai bertentangan dan tindakan RTLS klarifikasi diajukan.` : "";
    const tambahan = kontra + (r.rezimBerubah ? " Tempus delicti & rezim KUHP berubah — tinjau ulang pasal." : r.berubah ? " Tempus delicti perkara diperbarui dari kronologis." : "");
    return { ok: true, pesan: `Entri tersimpan (${KET[r.keyakinan]}).${tambahan}` };
  } catch (e) {
    return tangani(e);
  }
}

export async function hapusEntriAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await hapusEntri(p, String(f.get("entriId")));
    revalidatePath(`/perkara/${f.get("perkaraId")}/kronologis`);
    return { ok: true, pesan: "Entri dihapus" };
  } catch (e) {
    return tangani(e);
  }
}

export async function tandaiAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const ditandai = f.get("ditandai") === "true";
    await tandaiBertentangan(p, String(f.get("entriId")), ditandai, String(f.get("catatan") ?? ""));
    revalidatePath(`/perkara/${f.get("perkaraId")}/kronologis`);
    return { ok: true, pesan: ditandai ? "Ditandai bertentangan" : "Penanda dicabut" };
  } catch (e) {
    return tangani(e);
  }
}
