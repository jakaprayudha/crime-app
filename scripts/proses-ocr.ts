/** Memproses antrean OCR (mis. setelah server dimulai ulang). Jalankan: npm run ocr */
import { db } from "../src/lib/db";
import { prosesAntreanOcr } from "../src/lib/dokumen/layanan";
import { tutupOcr } from "../src/lib/dokumen/ocr";
prosesAntreanOcr(200)
  .then((h) => console.log(`${h.length} versi diproses:`, h.join(", ")))
  .finally(async () => { await tutupOcr(); await db.$disconnect(); });
