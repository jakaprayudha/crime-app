"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { alihFavorit, buatAkunPortal, GalatAhli, simpanAhli } from "@/lib/ahli/layanan";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatAhli) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}
export async function simpanAhliAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await simpanAhli(p, {
      nama: f.get("nama"), bidang: f.getAll("bidang").map(String), instansi: f.get("instansi"), sertifikasi: f.get("sertifikasi"), berlakuSampai: f.get("berlakuSampai"),
      kontak: f.get("kontak"), nik: f.get("nik"), konflik: String(f.get("konflik") ?? "").split(/[\n;]/).map((x) => x.trim()).filter(Boolean),
    }, String(f.get("ahliId") ?? "") || undefined);
    revalidatePath("/ahli");
    return { ok: true, pesan: "Direktori Ahli tersimpan" };
  } catch (e) {
    return tangani(e);
  }
}
export async function akunAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await buatAkunPortal(p, String(f.get("ahliId")));
    revalidatePath("/ahli");
    return { ok: true, pesan: `Akun portal dibuat — NRP/ID: ${r.nrp}, kata sandi awal: ${r.sandi} (ditampilkan sekali; sampaikan lewat saluran aman. 2FA wajib saat login pertama.)` };
  } catch (e) {
    return tangani(e);
  }
}
export async function favoritAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const fav = await alihFavorit(p, String(f.get("ahliId")));
    revalidatePath("/ahli");
    return { ok: true, pesan: fav ? "Ditambahkan ke favorit room" : "Dihapus dari favorit room" };
  } catch (e) {
    return tangani(e);
  }
}
