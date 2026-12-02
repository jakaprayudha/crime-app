"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { GalatDokumen, hapusDokumen, periksaFormil, prosesOcrVersi, ubahMetadata, unggahDokumen, unggahVersiBaru, type BerkasMasuk } from "@/lib/dokumen/layanan";

async function ambilFile(f: FormData): Promise<BerkasMasuk> {
  const file = f.get("berkas");
  if (!(file instanceof File) || !file.size) throw new GalatDokumen("Pilih file yang akan diunggah");
  return { nama: file.name, isi: Buffer.from(await file.arrayBuffer()) };
}

const metadata = (f: FormData) => ({
  jenisKode: f.get("jenisKode"), judul: f.get("judul"), nomorSurat: f.get("nomorSurat"), tanggalDokumen: f.get("tanggalDokumen"), pihakId: f.get("pihakId"),
});

/** OCR berjalan setelah respons dikirim; bila server mati di tengah jalan, `npm run ocr` memproses sisa antrean. */
const jadwalkanOcr = (versiId: string) => after(() => prosesOcrVersi(versiId).catch((e) => console.error("OCR", versiId, e)));

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatDokumen) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}

export async function unggahAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const perkaraId = String(f.get("perkaraId"));
    const r = await unggahDokumen(p, perkaraId, metadata(f), await ambilFile(f));
    if (r.perluOcr) jadwalkanOcr(r.versiId);
    revalidatePath(`/perkara/${perkaraId}/berkas`);
    const bap = String(f.get("jenisKode") ?? "").startsWith("BAP_");
    return { ok: true, pesan: r.perluOcr ? `Dokumen tersimpan. OCR berjalan di latar belakang.${bap ? " Hasil screening BAP (unsur yang didukung & dampaknya ke goal) muncul di halaman dokumen dan dikirim sebagai notifikasi." : ""}` : "Dokumen tersimpan." };
  } catch (e) {
    return tangani(e);
  }
}

export async function versiBaruAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await unggahVersiBaru(p, String(f.get("dokumenId")), String(f.get("catatanPerubahan") ?? ""), await ambilFile(f));
    if (r.perluOcr) jadwalkanOcr(r.versiId);
    revalidatePath(`/perkara/${f.get("perkaraId")}/dokumen/${f.get("dokumenId")}`);
    return { ok: true, pesan: `Versi ${r.versi} tersimpan` };
  } catch (e) {
    return tangani(e);
  }
}

export async function metadataAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await ubahMetadata(p, String(f.get("dokumenId")), metadata(f));
    revalidatePath(`/perkara/${f.get("perkaraId")}/dokumen/${f.get("dokumenId")}`);
    return { ok: true, pesan: "Metadata tersimpan" };
  } catch (e) {
    return tangani(e);
  }
}

export async function hapusAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await hapusDokumen(p, String(f.get("dokumenId")), String(f.get("alasan") ?? ""));
    revalidatePath(`/perkara/${f.get("perkaraId")}/berkas`);
    return { ok: true, pesan: "Dokumen ditandai dihapus (tetap tersimpan untuk audit)" };
  } catch (e) {
    return tangani(e);
  }
}

export async function formilAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await periksaFormil(p, String(f.get("dokumenId")), { ditandatangani: f.get("ditandatangani") === "on", dicap: f.get("dicap") === "on", cocokkanOcr: f.get("cocokkanOcr") === "on" });
    revalidatePath(`/perkara/${f.get("perkaraId")}/dokumen/${f.get("dokumenId")}`);
    revalidatePath(`/perkara/${f.get("perkaraId")}/kelengkapan`);
    return { ok: true, pesan: "Pemeriksaan formil tersimpan" };
  } catch (e) {
    return tangani(e);
  }
}
