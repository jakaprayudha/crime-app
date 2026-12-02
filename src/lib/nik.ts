import { createHmac } from "node:crypto";
import { dekripsi, enkripsi } from "./enkripsi";

/** Validasi format NIK (16 digit, tanggal lahir di digit 7–12 masuk akal). */
export function nikValid(nik: string): boolean {
  if (!/^\d{16}$/.test(nik)) return false;
  return tanggalLahirDariNik(nik) !== null;
}

/** Tanggal lahir dari NIK: DDMMYY, perempuan DD+40. Abad ditebak (≤ tahun ini → 20xx). */
export function tanggalLahirDariNik(nik: string, sekarang = new Date()): Date | null {
  let dd = Number(nik.slice(6, 8));
  const mm = Number(nik.slice(8, 10)), yy = Number(nik.slice(10, 12));
  if (dd > 40) dd -= 40;
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return null;
  const abad = 2000 + yy <= sekarang.getFullYear() ? 2000 : 1900;
  const d = new Date(Date.UTC(abad + yy, mm - 1, dd));
  return d.getUTCMonth() === mm - 1 ? d : null;
}

export function jenisKelaminDariNik(nik: string): "L" | "P" {
  return Number(nik.slice(6, 8)) > 40 ? "P" : "L";
}

function kunciHmac() {
  return Buffer.from(process.env.KUNCI_ENKRIPSI ?? "", "base64");
}

export const hashNik = (nik: string) => createHmac("sha256", kunciHmac()).update("nik:" + nik).digest("hex");

export function simpanNik(nik: string | null | undefined) {
  if (!nik) return { nikTerenkripsi: null, nikHash: null };
  return { nikTerenkripsi: enkripsi(nik), nikHash: hashNik(nik) };
}

export const bukaNik = (terenkripsi: string | null) => (terenkripsi ? dekripsi(terenkripsi) : null);

/** NIK disamarkan untuk tampilan: 3174••••••••0001 */
export const samarkanNik = (nik: string | null) => (nik ? nik.slice(0, 4) + "•".repeat(8) + nik.slice(12) : "—");
