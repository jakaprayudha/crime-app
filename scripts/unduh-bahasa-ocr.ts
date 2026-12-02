/** Mengunduh data bahasa OCR (tessdata_fast: Indonesia + Inggris) ke data/ocr. Cukup sekali per server. */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const DIR = process.env.OCR_DATA_DIR ?? path.join(process.cwd(), "data/ocr");
const SUMBER = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main";

async function main() {
  await mkdir(DIR, { recursive: true });
  for (const bahasa of ["ind", "eng"]) {
    const tujuan = path.join(DIR, `${bahasa}.traineddata`);
    if (existsSync(tujuan)) { console.log(`${bahasa}: sudah ada`); continue; }
    const r = await fetch(`${SUMBER}/${bahasa}.traineddata`);
    if (!r.ok) throw new Error(`Gagal mengunduh ${bahasa}: HTTP ${r.status}`);
    await writeFile(tujuan, Buffer.from(await r.arrayBuffer()));
    console.log(`${bahasa}: diunduh`);
  }
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
