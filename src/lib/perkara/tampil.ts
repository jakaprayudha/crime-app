import type { Pihak } from "@prisma/client";
import { usiaPada } from "../hukum/tanggal";

export const LABEL_PERAN_PIHAK = { TERSANGKA: "Tersangka", KORBAN: "Korban", SAKSI: "Saksi", PELAPOR: "Pelapor" } as const;

/** Pihak rentan (HK-06): anak saat tempus, korban kekerasan seksual, atau ditandai rentan oleh penyidik. */
export function rentan(p: Pick<Pihak, "peran" | "tanggalLahir" | "korbanKekerasanSeksual"> & { rentanManual?: boolean }, tempus: Date) {
  const anak = p.tanggalLahir ? usiaPada(p.tanggalLahir, tempus) < 18 : false;
  return anak || (p.peran === "KORBAN" && p.korbanKekerasanSeksual) || !!p.rentanManual;
}

/** Nama disamarkan menjadi inisial untuk pihak rentan di semua tampilan. */
export function namaTampil(p: Pick<Pihak, "nama" | "peran" | "tanggalLahir" | "korbanKekerasanSeksual"> & { rentanManual?: boolean }, tempus: Date) {
  if (!rentan(p, tempus)) return p.nama;
  return p.nama.split(/\s+/).filter(Boolean).map((k) => k[0].toUpperCase() + ".").join("") + " (disamarkan)";
}
