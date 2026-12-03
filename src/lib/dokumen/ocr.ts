/**
 * Ekstraksi teks (B-06 OCR): teks PDF langsung dari text layer; halaman PDF tanpa teks (pindaian) dirender
 * lalu di-OCR; gambar di-OCR. Berjalan di server tanpa dependensi sistem (tesseract.js + pdfjs + @napi-rs/canvas).
 */
import { existsSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Worker } from "tesseract.js";
import type { JenisFile } from "./deteksi";

const MAKS_HALAMAN = Number(process.env.OCR_MAKS_HALAMAN ?? 50);
const MIN_KARAKTER_TEKS = 20; // di bawah ini halaman dianggap hasil pindaian
// Di Vercel hanya /tmp yang bisa ditulis (diunduh ulang otomatis saat instans baru)
const dirData = () => process.env.OCR_DATA_DIR ?? (process.env.VERCEL ? "/tmp/ocr-bahasa" : path.join(process.cwd(), "data/ocr"));

let pekerja: Promise<Worker> | null = null;
/** Unduh data bahasa OCR (tessdata_fast ind+eng, ±6 MB) bila belum ada — penting di hosting tanpa akses skrip manual. */
let unduhan: Promise<void> | null = null;
export function pastikanDataBahasa(dir = dirData()) {
  unduhan ??= (async () => {
    await mkdir(dir, { recursive: true });
    for (const bahasa of ["ind", "eng"]) {
      const tujuan = path.join(dir, `${bahasa}.traineddata`);
      if (existsSync(tujuan)) continue;
      const r = await fetch(`https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/${bahasa}.traineddata`);
      if (!r.ok) throw new Error(`Gagal mengunduh data bahasa OCR ${bahasa}: HTTP ${r.status}`);
      const sementara = `${tujuan}.${process.pid}.tmp`;
      await writeFile(sementara, Buffer.from(await r.arrayBuffer()));
      await rename(sementara, tujuan);
    }
  })().catch((e) => { unduhan = null; throw e; });
  return unduhan;
}

async function ambilPekerja(): Promise<Worker> {
  if (!existsSync(path.join(dirData(), "ind.traineddata")) || !existsSync(path.join(dirData(), "eng.traineddata"))) await pastikanDataBahasa();
  if (!pekerja) {
    const { createWorker } = await import("tesseract.js");
    pekerja = createWorker(["ind", "eng"], 1, { langPath: dirData(), cachePath: dirData(), gzip: false, logger: () => {} });
  }
  return pekerja;
}

async function ocrGambar(gambar: Buffer): Promise<string> {
  const w = await ambilPekerja();
  return (await w.recognize(gambar)).data.text.trim();
}

type CanvasFactory = { create: (w: number, h: number) => { canvas: { toBuffer: (t: "image/png") => Buffer }; context: unknown } };

async function teksPdf(isi: Buffer): Promise<{ teks: string; halaman: number; halamanOcr: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(isi), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  const bagian: string[] = [];
  let halamanOcr = 0;
  const n = Math.min(doc.numPages, MAKS_HALAMAN);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const isiTeks = await page.getTextContent();
    let teks = isiTeks.items.map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : " ") : "")).join("").trim();
    if (teks.replace(/\s/g, "").length < MIN_KARAKTER_TEKS) {
      const vp = page.getViewport({ scale: 2 });
      const { canvas, context } = (doc as unknown as { canvasFactory: CanvasFactory }).canvasFactory.create(Math.ceil(vp.width), Math.ceil(vp.height));
      await page.render({ canvasContext: context as never, canvas: canvas as never, viewport: vp }).promise;
      teks = await ocrGambar(canvas.toBuffer("image/png"));
      halamanOcr++;
    }
    bagian.push(`--- Halaman ${i} ---\n${teks}`);
    page.cleanup();
  }
  await doc.destroy();
  if (doc.numPages > n) bagian.push(`--- ${doc.numPages - n} halaman berikutnya tidak diproses (batas ${MAKS_HALAMAN}) ---`);
  return { teks: bagian.join("\n\n"), halaman: doc.numPages, halamanOcr };
}

export type HasilEkstraksi = { teks: string; halaman: number | null; catatan: string | null };

export async function ekstrakTeks(isi: Buffer, jenis: JenisFile): Promise<HasilEkstraksi> {
  switch (jenis.ocr) {
    case "TEKS":
      return { teks: isi.toString("utf8"), halaman: null, catatan: null };
    case "GAMBAR":
      return { teks: await ocrGambar(isi), halaman: 1, catatan: "OCR gambar" };
    case "PDF": {
      const r = await teksPdf(isi);
      return { teks: r.teks, halaman: r.halaman, catatan: r.halamanOcr ? `${r.halamanOcr} halaman pindaian di-OCR` : "Teks dari lapisan teks PDF" };
    }
    default:
      throw new Error("Jenis file tidak didukung OCR");
  }
}

/** Menutup pekerja OCR (untuk skrip/uji). */
export async function tutupOcr() {
  if (pekerja) await (await pekerja).terminate();
  pekerja = null;
}
