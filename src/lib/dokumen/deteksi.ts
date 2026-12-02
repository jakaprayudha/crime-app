/** Deteksi jenis file dari isi (magic bytes), bukan dari nama/klaim browser. */
export type JenisFile = { mime: string; ocr: "PDF" | "GAMBAR" | "TEKS" | null; ekstensi: string };

const DIDUKUNG: Record<string, JenisFile> = {
  pdf: { mime: "application/pdf", ocr: "PDF", ekstensi: "pdf" },
  png: { mime: "image/png", ocr: "GAMBAR", ekstensi: "png" },
  jpg: { mime: "image/jpeg", ocr: "GAMBAR", ekstensi: "jpg" },
  txt: { mime: "text/plain; charset=utf-8", ocr: "TEKS", ekstensi: "txt" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ocr: null, ekstensi: "docx" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ocr: null, ekstensi: "xlsx" },
};

export const EKSTENSI_DITERIMA = ".pdf,.png,.jpg,.jpeg,.txt,.docx,.xlsx";

export function deteksiJenis(isi: Buffer, namaFile: string): JenisFile | null {
  const ext = namaFile.toLowerCase().split(".").pop() ?? "";
  const awal = (s: string | number[]) => (typeof s === "string" ? isi.subarray(0, s.length).toString("latin1") === s : s.every((b, i) => isi[i] === b));
  if (awal("%PDF-")) return DIDUKUNG.pdf;
  if (awal([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return DIDUKUNG.png;
  if (awal([0xff, 0xd8, 0xff])) return DIDUKUNG.jpg;
  if (awal([0x50, 0x4b, 0x03, 0x04]) && (ext === "docx" || ext === "xlsx")) {
    const penanda = ext === "docx" ? "word/" : "xl/";
    return isi.includes(Buffer.from(penanda)) ? DIDUKUNG[ext] : null;
  }
  if (ext === "txt") {
    const teks = isi.toString("utf8");
    // Tolak biner/HTML yang menyamar sebagai teks
    if (teks.includes("�") || /\u0000/.test(teks) || /<\s*(script|html|iframe)/i.test(teks)) return null;
    return DIDUKUNG.txt;
  }
  return null;
}

/** Nama file aman untuk disimpan & ditampilkan. */
export function namaFileAman(nama: string, ekstensi: string) {
  const dasar = nama.replace(/\.[^.]*$/, "").normalize("NFKC").replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 100).trim() || "dokumen";
  return `${dasar}.${ekstensi}`;
}

/** HK-03: deteksi rekaman audio-video dari isi (hanya untuk rekaman pemeriksaan, bukan dokumen berkas). */
export function deteksiMedia(isi: Buffer): { mime: string; ekstensi: string } | null {
  const h = (a: number, s: string) => isi.subarray(a, a + s.length).toString("latin1") === s;
  if (h(4, "ftyp")) { const merek = isi.subarray(8, 12).toString("latin1"); return merek.startsWith("M4A") ? { mime: "audio/mp4", ekstensi: "m4a" } : { mime: "video/mp4", ekstensi: "mp4" }; }
  if (isi[0] === 0x1a && isi[1] === 0x45 && isi[2] === 0xdf && isi[3] === 0xa3) return { mime: "video/webm", ekstensi: "webm" };
  if (h(0, "RIFF") && h(8, "WAVE")) return { mime: "audio/wav", ekstensi: "wav" };
  if (h(0, "OggS")) return { mime: "audio/ogg", ekstensi: "ogg" };
  if (h(0, "ID3") || (isi[0] === 0xff && (isi[1] & 0xe0) === 0xe0)) return { mime: "audio/mpeg", ekstensi: "mp3" };
  return null;
}
