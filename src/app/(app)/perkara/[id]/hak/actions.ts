"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { aturDiversi, aturPerlindungan, aturPihak, batalSesi, catatAdvokat, catatHak, catatPemberitahuanKeluarga, catatPendamping, catatRekaman, jadwalkanSesi, selesaikanSesi } from "@/lib/hak/layanan";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
async function jalankan(f: FormData, fn: (p: Awaited<ReturnType<typeof wajibLogin>>) => Promise<string | void>, pesan: string): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await fn(p);
    revalidatePath(`/perkara/${f.get("perkaraId")}`, "layout");
    return { ok: true, pesan: r || pesan };
  } catch (e) {
    console.error(e);
    return { galat: pesanGalat(e) };
  }
}

export const jadwalAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => {
  const r = await jadwalkanSesi(p, s(f, "perkaraId"), { pihakId: f.get("pihakId"), jadwal: f.get("jadwal"), lokasi: f.get("lokasi"), advokatNama: f.get("advokatNama"), advokatNomor: f.get("advokatNomor") });
  return `Pemeriksaan #${r.sesi.nomor} dijadwalkan.${r.peringatan.length ? ` ⚠ ${r.peringatan.join("; ")}` : ""}`;
}, "");
export const pihakAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => aturPihak(p, s(f, "pihakId"), { bahasaDipakai: s(f, "bahasaDipakai"), rentanManual: f.get("rentanManual") === "on" }), "Profil hak pihak tersimpan");
export const hakAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => catatHak(p, s(f, "sesiId"), f.getAll("kode").map(String), s(f, "hakDokumenId")), "Pemberitahuan hak tercatat");
export const advokatAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => catatAdvokat(p, s(f, "sesiId"), { nama: s(f, "nama"), nomor: s(f, "nomor"), hadir: f.get("hadir") === "on", penolakanDokumenId: s(f, "penolakanDokumenId") || undefined }), "Data advokat tersimpan");
export const pendampingAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => {
  const jenis = f.getAll("jenis").map(String), nama = f.getAll("nama").map(String), instansi = f.getAll("instansi").map(String);
  return catatPendamping(p, s(f, "sesiId"), jenis.map((j, i) => ({ jenis: j, nama: nama[i] ?? "", instansi: instansi[i] })).filter((x) => x.jenis && x.nama.trim()));
}, "Pendamping tersimpan");
export const rekamanAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => {
  const file = f.get("berkas");
  const berkas = file instanceof File && file.size ? { nama: file.name, isi: Buffer.from(await file.arrayBuffer()) } : null;
  await catatRekaman(p, s(f, "sesiId"), { berkas, sha256: s(f, "sha256"), lokasi: s(f, "lokasi") });
}, "Rekaman tercatat");
export const selesaiAksi = async (_: HasilAksi, f: FormData) => jalankan(f, async (p) => {
  const t = await selesaikanSesi(p, s(f, "sesiId"), s(f, "bapDokumenId"));
  return t.length ? `Pemeriksaan selesai dengan temuan: ${t.map((x) => x.teks).join("; ")}` : "Pemeriksaan selesai — hak terpenuhi";
}, "");
export const batalAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => batalSesi(p, s(f, "sesiId"), s(f, "alasan")), "Sesi dibatalkan");
export const keluargaAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => catatPemberitahuanKeluarga(p, s(f, "tahananId"), { waktu: s(f, "waktu"), cara: s(f, "cara"), penerima: s(f, "penerima"), hubungan: s(f, "hubungan"), dokumenId: s(f, "dokumenId") || undefined }), "Pemberitahuan keluarga tercatat");
export const lindungAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => aturPerlindungan(p, s(f, "pihakId"), { rujukLpskPada: s(f, "rujukLpskPada") || undefined, nomorSuratLpsk: s(f, "nomorSuratLpsk"), statusLpsk: s(f, "statusLpsk") || undefined, restitusiDiajukan: f.get("restitusiDiajukan") === "on", nilaiRestitusi: s(f, "nilaiRestitusi"), catatan: s(f, "catatan") }), "Perlindungan korban tersimpan");
export const diversiAksi = async (_: HasilAksi, f: FormData) => jalankan(f, (p) => aturDiversi(p, s(f, "pihakId"), { pengulangan: f.get("pengulangan") === "on", dimulaiPada: s(f, "dimulaiPada") || undefined, hasil: s(f, "hasil") || undefined, selesaiPada: s(f, "selesaiPada") || undefined, dokumenId: s(f, "dokumenId") || undefined, catatan: s(f, "catatan") }), "Diversi tercatat");
