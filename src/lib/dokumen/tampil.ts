import type { BagianBerkas, StatusOcr } from "@prisma/client";

/** Urutan & nama 10 bagian berkas (PRD Fitur 1). */
export const BAGIAN: [BagianBerkas, string][] = [
  ["SAMPUL", "1. Sampul & daftar isi"],
  ["LAPORAN", "2. Laporan polisi / dasar penyidikan"],
  ["SURAT_PERINTAH", "3. Surat perintah penyidikan & SPDP"],
  ["KRONOLOGIS", "4. Kronologis perkara"],
  ["BAP", "5. BAP saksi, ahli, tersangka"],
  ["UPAYA_PAKSA", "6. Upaya paksa"],
  ["BARANG_BUKTI", "7. Barang bukti & bukti elektronik"],
  ["GELAR", "8. Hasil gelar perkara"],
  ["RESUME", "9. Resume penyidik"],
  ["P19", "10. Riwayat P-19 & pemenuhan petunjuk"],
];

export const LABEL_OCR: Record<StatusOcr, [string, "abu" | "hijau" | "kuning" | "merah" | "biru"]> = {
  MENUNGGU: ["OCR menunggu", "kuning"],
  DIPROSES: ["OCR diproses", "biru"],
  SELESAI: ["teks tersedia", "hijau"],
  GAGAL: ["OCR gagal", "merah"],
  TIDAK_DIDUKUNG: ["tanpa OCR", "abu"],
};

export const ukuranTeks = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);
export const hashPendek = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;
