/**
 * Build di Vercel (dipanggil otomatis lewat skrip "vercel-build"):
 * prisma generate → prisma migrate deploy (bila DATABASE_URL ada) → next build.
 * Migrasi hanya MENAMBAH (aplikasi ini tidak memakai migrasi yang menghapus data).
 */
import { execSync } from "node:child_process";

const jalan = (cmd) => { console.log(`▶ ${cmd}`); execSync(cmd, { stdio: "inherit" }); };
jalan("npx prisma generate");
// Migrasi wajib lewat koneksi LANGSUNG (bukan pooler) — integrasi Neon di Vercel menyediakan keduanya
const urlLangsung = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (urlLangsung) { console.log("▶ npx prisma migrate deploy"); execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: urlLangsung } }); }
else console.warn("⚠ DATABASE_URL belum diatur — migrasi database dilewati");
jalan("npx next build");
