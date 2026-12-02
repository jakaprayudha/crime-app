"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { GalatBerkas, lepasBukti, tautkanBukti } from "@/lib/berkas/matriks";
import { aturChecklistManual } from "@/lib/berkas/kelengkapan";
import { catatP19, catatP21, kirimBerkas } from "@/lib/berkas/pengiriman";
import { GalatIntegritas } from "@/lib/penyimpanan";
import { GalatRtls } from "@/lib/rtls/layanan";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatBerkas || e instanceof GalatRtls) return { galat: e.message };
  if (e instanceof GalatIntegritas) return { galat: `Integritas dokumen gagal — berkas tidak dikirim. ${e.message}` };
  console.error(e);
  return { galat: pesanGalat(e) };
}

const segarkan = (id: unknown) => { revalidatePath(`/perkara/${id}/kelengkapan`); revalidatePath(`/perkara/${id}/rtls`); };

export async function tautkanBuktiAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const perkaraId = String(f.get("perkaraId"));
    await tautkanBukti(p, perkaraId, { unsurId: f.get("unsurId"), dokumenId: f.get("dokumenId"), jenis: f.get("jenis"), halaman: f.get("halaman"), keterangan: f.get("keterangan") });
    segarkan(perkaraId);
    return { ok: true, pesan: "Alat bukti ditautkan" };
  } catch (e) {
    return tangani(e);
  }
}

export async function lepasBuktiAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await lepasBukti(p, String(f.get("buktiId")));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: "Tautan dilepas" };
  } catch (e) {
    return tangani(e);
  }
}

export async function checklistAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await aturChecklistManual(p, String(f.get("perkaraId")), String(f.get("butir")), String(f.get("status")), String(f.get("catatan") ?? ""));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: "Checklist tersimpan" };
  } catch (e) {
    return tangani(e);
  }
}

export async function kirimBerkasAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const k = await kirimBerkas(p, String(f.get("perkaraId")));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: `Berkas terkirim (Tahap I ke-${k.ke}, ${k.halaman} halaman). PDF yang dikirim tersimpan dengan SHA-256 ${k.sha256.slice(0, 12)}…` };
  } catch (e) {
    return tangani(e);
  }
}

export async function p19Aksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const perkaraId = String(f.get("perkaraId"));
    const r = await catatP19(p, perkaraId, { nomorSurat: f.get("nomorSurat"), tanggal: f.get("tanggal"), dokumenId: f.get("dokumenId"), petunjuk: String(f.get("petunjuk") ?? ""), pjId: String(f.get("pjId") ?? "") });
    segarkan(perkaraId);
    return { ok: true, pesan: `P-19 tercatat: ${r.petunjuk.length} petunjuk menjadi tindakan RTLS (menunggu persetujuan atasan).` };
  } catch (e) {
    return tangani(e);
  }
}

export async function p21Aksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await catatP21(p, String(f.get("perkaraId")), { nomorSurat: f.get("nomorSurat"), tanggal: f.get("tanggal"), dokumenId: f.get("dokumenId") });
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: "P-21 tercatat — berkas dinyatakan lengkap." };
  } catch (e) {
    return tangani(e);
  }
}
