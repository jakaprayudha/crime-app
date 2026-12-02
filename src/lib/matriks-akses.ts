/**
 * Matriks hak akses PRD (bagian "Matriks hak akses"). Berlaku di dalam cakupan room peran tersebut
 * (lihat lib/akses.ts). U = buat/ubah, S = setujui, L = lihat.
 */
import type { Peran } from "@prisma/client";

export type Hak = "U" | "S" | "L";
export type Fitur =
  | "BERKAS"
  | "KRONOLOGIS"
  | "RTLS"
  | "PERMINTAAN_AHLI"
  | "BAP_AHLI"
  | "BARANG_BUKTI"
  | "TAHANAN"
  | "SP3_RJ"
  | "PENEMPATAN_ROOM"
  | "ATURAN_PENEMPATAN"
  | "LOG_AUDIT"
  | "PENOMORAN_SURAT"
  | "BASIS_DATA_HUKUM";

type Baris = Partial<Record<Peran, Hak[]>>;

export const MATRIKS: Record<Fitur, Baris> = {
  BERKAS: { PENYIDIK: ["U", "L"], KANIT: ["U", "S", "L"], KASUBDIT: ["L", "S"], DIREKTUR: ["L", "S"], WASSIDIK: ["L"], MINDIK: ["L"] /* sampul & penomoran saja */ },
  KRONOLOGIS: { PENYIDIK: ["U", "L"], KANIT: ["U", "L"], KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], AHLI: ["L"] /* bagian terkait */ },
  RTLS: { PENYIDIK: ["U", "L"], KANIT: ["U", "S", "L"], KASUBDIT: ["L", "S"], DIREKTUR: ["L", "S"], WASSIDIK: ["L"] },
  PERMINTAAN_AHLI: { PENYIDIK: ["U", "L"], KANIT: ["S", "L"], KASUBDIT: ["S", "L"] /* bila berbiaya */, DIREKTUR: ["S", "L"], WASSIDIK: ["L"], AHLI: ["L"], MINDIK: ["U"] /* surat */ },
  BAP_AHLI: { PENYIDIK: ["L"], KANIT: ["L"], KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], AHLI: ["U", "L"] /* miliknya */ },
  BARANG_BUKTI: { PENYIDIK: ["U", "L"], KANIT: ["S", "L"], KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], AHLI: ["L"] /* yang dikirim */, MINDIK: ["U", "L"] /* gudang */ },
  TAHANAN: { PENYIDIK: ["U", "L"], KANIT: ["S", "L"], KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], MINDIK: ["U", "L"] },
  SP3_RJ: { PENYIDIK: ["U"] /* usulan */, KANIT: ["S", "L"], KASUBDIT: ["S", "L"], DIREKTUR: ["S", "L"] /* akhir */, WASSIDIK: ["L"] },
  PENEMPATAN_ROOM: { PENYIDIK: ["L"], KANIT: ["L"], KASUBDIT: ["L", "S"], DIREKTUR: ["L", "S"], WASSIDIK: ["L"], MINDIK: ["L"] },
  ATURAN_PENEMPATAN: { KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], PENGELOLA_ATURAN: ["U", "L"] },
  LOG_AUDIT: { KASUBDIT: ["L"], DIREKTUR: ["L"] /* room sendiri */, WASSIDIK: ["L"] /* semua */ },
  PENOMORAN_SURAT: { MINDIK: ["U", "L"] },
  BASIS_DATA_HUKUM: { PENYIDIK: ["L"], KANIT: ["L"], KASUBDIT: ["L"], DIREKTUR: ["L"], WASSIDIK: ["L"], PENGELOLA_ATURAN: ["U", "L"] },
};

export function punyaHak(peran: Peran, fitur: Fitur, hak: Hak): boolean {
  return MATRIKS[fitur][peran]?.includes(hak) ?? false;
}

export function peranDenganHak(fitur: Fitur, hak: Hak): Peran[] {
  return (Object.entries(MATRIKS[fitur]) as [Peran, Hak[]][]).filter(([, h]) => h.includes(hak)).map(([p]) => p);
}
