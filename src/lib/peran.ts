import type { Peran } from "@prisma/client";

export const LABEL_PERAN: Record<Peran, string> = {
  PENYIDIK: "Penyidik / Penyidik Pembantu",
  KANIT: "Kanit",
  KASUBDIT: "Kasubdit",
  DIREKTUR: "Direktur",
  WASSIDIK: "Pengawas Penyidikan (Wassidik)",
  AHLI: "Ahli",
  MINDIK: "Admin / Mindik",
  PENGELOLA_ATURAN: "Pengelola Aturan (Tim Hukum)",
};

import { peranDenganHak } from "./matriks-akses";

/** Peran yang boleh membuka log audit (Wassidik: semua; Kasubdit/Direktur: room sendiri). */
export const PERAN_LIHAT_AUDIT: Peran[] = peranDenganHak("LOG_AUDIT", "L");
/** Peran yang melihat halaman Room (cakupan sesuai RM-02). */
export const PERAN_LIHAT_ROOM: Peran[] = ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "MINDIK", "WASSIDIK"];
export const PERAN_LIHAT_PERKARA: Peran[] = peranDenganHak("BERKAS", "L");
export const PERAN_PENOMORAN: Peran[] = peranDenganHak("PENOMORAN_SURAT", "L");
export const PERAN_LIHAT_HUKUM: Peran[] = peranDenganHak("BASIS_DATA_HUKUM", "L");
export const PERAN_KELOLA_HUKUM: Peran[] = peranDenganHak("BASIS_DATA_HUKUM", "U");
export const PERAN_LIHAT_ATURAN_PENEMPATAN: Peran[] = peranDenganHak("ATURAN_PENEMPATAN", "L");
export const PERAN_BUAT_PERKARA: Peran[] = peranDenganHak("BERKAS", "U");
export const PERAN_TRIASE: Peran[] = peranDenganHak("PENEMPATAN_ROOM", "S");
/** Dasbor & laporan bulanan (RM-06, R-05): peran yang memantau RTLS. */
export const PERAN_DASBOR: Peran[] = peranDenganHak("RTLS", "L");
/** Tab Ahli di perkara: yang melihat (L) atau mengurus surat (U, Mindik) permintaan Ahli; Ahli memakai portal. */
export const PERAN_AHLI_PERKARA: Peran[] = [...new Set([...peranDenganHak("PERMINTAAN_AHLI", "L"), ...peranDenganHak("PERMINTAAN_AHLI", "U")])].filter((x) => x !== "AHLI");
