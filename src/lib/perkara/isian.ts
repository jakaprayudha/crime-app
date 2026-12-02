/** Bentuk isian formulir perkara — dipakai bersama oleh halaman server dan komponen klien. */
import type { PasalDTO } from "./pasal-dto";

export type PihakIsian = {
  kunci: string;
  id?: string;
  peran: "TERSANGKA" | "KORBAN" | "SAKSI" | "PELAPOR";
  jenis: "ORANG" | "KORPORASI";
  nama: string;
  nik: string;
  tanggalLahir: string;
  jenisKelamin: "" | "L" | "P";
  alamat: string;
  pekerjaan: string;
  penyelenggaraNegara: boolean;
  korbanKekerasanSeksual: boolean;
  disabilitas: boolean;
  nomorIndukBerusaha: string;
  bentukBadan: string;
  pengurusDariKunci: string;
};

export type PasalIsian = { dto: PasalDTO; diterapkan: "" | "LAMA" | "BARU"; alasanPeralihan: string; juncto: string };

export type DataAwal = {
  nomorLp: string;
  tanggalLp: string;
  judul: string;
  uraian: string;
  tempusMulai: string;
  tempusSelesai: string;
  tempusPerkiraan: boolean;
  locusAlamat: string;
  locusKota: string;
  locusProvinsi: string;
  nilaiKerugian: string;
  buktiElektronikUtama: boolean;
  indikasiAliranDana: boolean;
  pasal: PasalIsian[];
  pihak: PihakIsian[];
};

let nomorKunci = 0;
const kunciBaru = () => `k${Date.now().toString(36)}${nomorKunci++}`;
export const pihakKosong = (peran: PihakIsian["peran"] = "PELAPOR", jenis: PihakIsian["jenis"] = "ORANG"): PihakIsian => ({
  kunci: kunciBaru(), peran, jenis, nama: "", nik: "", tanggalLahir: "", jenisKelamin: "", alamat: "", pekerjaan: "",
  penyelenggaraNegara: false, korbanKekerasanSeksual: false, disabilitas: false, nomorIndukBerusaha: "", bentukBadan: "", pengurusDariKunci: "",
});

