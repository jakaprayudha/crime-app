"use server";

import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/sesi";
import { PERAN_LIHAT_ATURAN_PENEMPATAN } from "@/lib/peran";
import { hitungSkor, ringkasAlasan, type DataAnalisis, type HasilSkor } from "@/lib/penempatan/skor";

export type HasilSimulasi = { galat?: string; hasil?: HasilSkor; alasan?: string } | undefined;

/** Menjalankan set aturan (termasuk draf) terhadap data rekaan — tidak menyimpan apa pun. */
export async function simulasiAturan(_: HasilSimulasi, f: FormData): Promise<HasilSimulasi> {
  await wajibLogin(PERAN_LIHAT_ATURAN_PENEMPATAN);
  const set = await db.setAturanPenempatan.findUnique({ where: { id: String(f.get("setId")) }, include: { aturan: true } });
  if (!set) return { galat: "Set aturan tidak ditemukan" };
  const uu = await db.undangUndang.findMany();
  const pasal = String(f.get("pasal") ?? "")
    .split("\n").map((x) => x.trim()).filter(Boolean)
    .map((baris) => {
      const i = baris.indexOf(":");
      const uuKode = i > 0 ? baris.slice(0, i).trim() : baris;
      return { uuKode, nomor: i > 0 ? baris.slice(i + 1).trim() : "", uuSingkatan: uu.find((u) => u.kode === uuKode)?.singkatan ?? uuKode };
    });
  const on = (k: string) => f.get(k) === "on";
  const kerugian = String(f.get("kerugian") ?? "").replace(/\D/g, "");
  const pihak: DataAnalisis["pihak"] = [];
  if (on("korbanAnak")) pihak.push({ peran: "KORBAN", jenis: "ORANG", usia: 12, korbanKekerasanSeksual: false, penyelenggaraNegara: false });
  if (on("kekerasanSeksual")) pihak.push({ peran: "KORBAN", jenis: "ORANG", usia: 25, korbanKekerasanSeksual: true, penyelenggaraNegara: false });
  if (on("penyelenggara")) pihak.push({ peran: "TERSANGKA", jenis: "ORANG", usia: 45, korbanKekerasanSeksual: false, penyelenggaraNegara: true });
  if (on("korporasi")) pihak.push({ peran: "TERSANGKA", jenis: "KORPORASI", usia: null, korbanKekerasanSeksual: false, penyelenggaraNegara: false });
  const hasil = hitungSkor(
    { teks: String(f.get("teks") ?? ""), pasal, buktiElektronikUtama: on("bukti"), indikasiAliranDana: on("aliranDana"), nilaiKerugian: kerugian ? BigInt(kerugian) : null, pihak },
    set.aturan, set,
  );
  return { hasil, alasan: ringkasAlasan(hasil) };
}
