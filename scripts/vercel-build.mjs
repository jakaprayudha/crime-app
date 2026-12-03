/**
 * Build di Vercel (dipanggil otomatis lewat skrip "vercel-build"):
 * prisma generate → prisma migrate deploy (bila DATABASE_URL ada) → next build.
 * Migrasi hanya MENAMBAH (aplikasi ini tidak memakai migrasi yang menghapus data).
 */
import { execSync } from "node:child_process";

const jalan = (cmd) => { console.log(`▶ ${cmd}`); execSync(cmd, { stdio: "inherit" }); };
jalan("npx prisma generate");
// Migrasi wajib lewat koneksi LANGSUNG (bukan pooler) — integrasi Neon di Vercel menyediakan keduanya
const bersih = (v) => v?.trim().replace(/^(["'])(.*)\1$/, "$2").trim() || undefined;
const urlLangsung = ["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL"].map((n) => bersih(process.env[n])).find(Boolean);
if (!urlLangsung) console.warn("⚠ Tidak ada URL database (DATABASE_URL / POSTGRES_*). Hubungkan Neon di tab Storage → environment Production, lalu deploy ulang.");
if (urlLangsung) { console.log("▶ npx prisma migrate deploy"); execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: urlLangsung } }); }
jalan("npx next build");
