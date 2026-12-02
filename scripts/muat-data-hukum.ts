/** Jalankan: npm run muat:hukum — memuat data awal hukum yang belum ada (tidak menimpa perubahan dari UI). */
import { db } from "../src/lib/db";
import { muatDataHukum } from "../src/lib/hukum/muat";

muatDataHukum()
  .then((h) => console.log("Data hukum dimuat:", h))
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => db.$disconnect());
