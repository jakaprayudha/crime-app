"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { catatPengirimanPemberitahuan, putuskan, usulkan } from "@/lib/penutupan/layanan";
import { catatPraperadilan, catatPutusan, tambahJadwal } from "@/lib/praperadilan/layanan";
import { ajukanPelimpahanManual } from "@/lib/penempatan/tempatkan";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<string | void | unknown>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await fn(p);
    revalidatePath(`/perkara/${f.get("perkaraId")}`, "layout");
    return { ok: true, pesan: typeof r === "string" ? r : pesan };
  } catch (e) {
    console.error(e);
    return { galat: pesanGalat(e) };
  }
}
/** Baris pertemuan: "YYYY-MM-DD | yang hadir | tokoh (opsional)". */
const pertemuan = (t: string) => t.split("\n").map((b) => b.split("|").map((x) => x.trim())).filter((x) => x[0]).map(([tanggal, hadir, tokoh]) => ({ tanggal, hadir: hadir ?? "", tokoh: tokoh || undefined }));

export const usulAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => usulkan(p, s(f, "perkaraId"), {
  jenis: s(f, "jenis"), alasan: s(f, "alasan") || (s(f, "jenis") === "RJ" ? "PERDAMAIAN" : ""), rincian: s(f, "rincian"), dasarHukum: s(f, "dasarHukum"), gelarDokumenId: s(f, "gelarDokumenId"),
  pemohon: s(f, "pemohon"), pertemuan: pertemuan(s(f, "pertemuan")), kesepakatanDokumenId: s(f, "kesepakatanDokumenId"), pemenuhanDokumenId: s(f, "pemenuhanDokumenId"),
}), "Usulan penutupan diajukan — menunggu persetujuan bertingkat");
export const putuskanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => putuskan(p, s(f, "penutupanId"), s(f, "keputusan") === "setuju", s(f, "catatan"), f.get("verifikasi") === "on"), "Keputusan tersimpan");
export const kirimAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => catatPengirimanPemberitahuan(p, s(f, "pemberitahuanId"), { cara: s(f, "cara"), dikirimPada: s(f, "dikirimPada"), diterimaPada: s(f, "diterimaPada") || undefined, dokumenBuktiId: s(f, "dokumenBuktiId") || undefined }), "Pengiriman pemberitahuan tercatat");
export const praperadilanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => catatPraperadilan(p, s(f, "perkaraId"), { objek: s(f, "objek"), pemohon: s(f, "pemohon"), nomorPerkaraPn: s(f, "nomorPerkaraPn"), pengadilan: s(f, "pengadilan"), kuasaHukum: s(f, "kuasaHukum"), jadwalSidang: s(f, "jadwal") ? [s(f, "jadwal")] : [] }), "Permohonan praperadilan tercatat");
export const jadwalAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => tambahJadwal(p, s(f, "praperadilanId"), s(f, "jadwal")), "Jadwal sidang ditambahkan");
export const putusanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => { const t = await catatPutusan(p, s(f, "praperadilanId"), { putusan: s(f, "putusan"), tanggal: s(f, "tanggal"), amar: s(f, "amar"), dokumenId: s(f, "dokumenId") }); return t ? `Putusan tercatat — tindakan RTLS pemulihan #${t.nomor} diajukan` : "Putusan tercatat"; }, "");
export const pelimpahanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => ajukanPelimpahanManual(p, s(f, "perkaraId"), s(f, "roomTujuanId"), s(f, "alasan")), "Usulan pelimpahan dikirim ke atasan room tujuan");
