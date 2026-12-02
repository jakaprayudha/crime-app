/** Menarik tanggal & nomor surat dari teks hasil OCR (untuk isian otomatis; ditandai agar diperiksa penyidik). */
const BULAN = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"];

function buat(t: number, b: number, h: number): Date | null {
  if (b < 1 || b > 12 || h < 1 || h > 31 || t < 1990 || t > 2100) return null;
  if (new Date(Date.UTC(t, b - 1, h)).getUTCMonth() !== b - 1) return null; // mis. 31 Februari
  return new Date(`${t}-${String(b).padStart(2, "0")}-${String(h).padStart(2, "0")}T00:00:00+07:00`);
}

/**
 * Tanggal surat. Prioritas: "<Kota>, 3 Oktober 2026" (baris tanda tangan) → "tanggal 3 Oktober 2026" → tanggal pertama.
 */
export function ekstrakTanggal(teks: string): Date | null {
  const namaBulan = BULAN.join("|");
  const pola = [
    new RegExp(`[A-Z][a-zA-Z ]{2,30},\\s*(\\d{1,2})\\s+(${namaBulan})\\s+(\\d{4})`, "i"),
    new RegExp(`tanggal\\s+(\\d{1,2})\\s+(${namaBulan})\\s+(\\d{4})`, "i"),
    new RegExp(`(\\d{1,2})\\s+(${namaBulan})\\s+(\\d{4})`, "i"),
  ];
  for (const p of pola) {
    const m = p.exec(teks);
    if (m) {
      const d = buat(Number(m[3]), BULAN.indexOf(m[2].toLowerCase()) + 1, Number(m[1]));
      if (d) return d;
    }
  }
  const m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/.exec(teks);
  return m ? buat(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

/** Nomor surat setelah kata "Nomor" / "No." */
export function ekstrakNomor(teks: string): string | null {
  const m = /\bNo(?:mor|\.)\s*:?\s*([A-Za-z0-9][A-Za-z0-9./\-]{3,80})/i.exec(teks);
  return m ? m[1].replace(/[.,]+$/, "") : null;
}
