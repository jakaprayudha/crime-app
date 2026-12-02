import type { Peran, TingkatRoom } from "@prisma/client";

/** Aturan penurunan peran dari jabatan (data personel). Urutan penting: yang lebih spesifik dulu. */
const ATURAN: { pola: RegExp; peran: Peran }[] = [
  { pola: /^(direktur|dir\b|dirreskrim)/i, peran: "DIREKTUR" },
  { pola: /^kasubdit/i, peran: "KASUBDIT" },
  { pola: /^kanit/i, peran: "KANIT" },
  { pola: /mindik/i, peran: "MINDIK" },
  { pola: /pengawas penyidikan|wassidik/i, peran: "WASSIDIK" },
  { pola: /penyidik/i, peran: "PENYIDIK" },
];

/** Tingkat room yang sah untuk tiap peran. WASSIDIK tidak terikat room (lintas room). */
export const TINGKAT_SAH: Partial<Record<Peran, TingkatRoom[]>> = {
  PENYIDIK: ["UNIT"],
  KANIT: ["UNIT"],
  KASUBDIT: ["SUBDIT"],
  DIREKTUR: ["DIREKTORAT"],
  MINDIK: ["DIREKTORAT"],
};

export function peranDariJabatan(jabatan: string): Peran | null {
  return ATURAN.find((a) => a.pola.test(jabatan.trim()))?.peran ?? null;
}
