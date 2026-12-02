/**
 * Menjalankan pengujian pada database & penyimpanan TERPISAH (tidak menyentuh data pengembangan).
 *   npm run uji          → uji logika (tests/*.ts)
 *   npm run uji:http     → + build produksi & uji HTTP (tests/http/*.cjs) di port 3100
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const akar = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const env = Object.fromEntries(readFileSync(path.join(akar, ".env"), "utf8").split("\n").map((l) => l.match(/^([A-Z_0-9]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const urlUji = process.env.DATABASE_URL_UJI ?? env.DATABASE_URL_UJI;
if (!urlUji) throw new Error("DATABASE_URL_UJI belum diatur di .env");
const u = new URL(urlUji);
const namaDb = u.pathname.slice(1);
if (!namaDb.endsWith("_uji")) throw new Error(`Menolak: database uji harus berakhiran _uji (dapat: ${namaDb})`);

const koneksi = ["-h", u.hostname, "-p", u.port || "5432", ...(u.username ? ["-U", decodeURIComponent(u.username)] : [])];
const pgEnv = { ...process.env, ...(u.password ? { PGPASSWORD: decodeURIComponent(u.password) } : {}) };
const penyimpanan = path.join(akar, "storage-uji");
const envUji = { ...process.env, DATABASE_URL: urlUji, PENYIMPANAN_DIR: penyimpanan, NODE_ENV: "test" };
const jalan = (cmd, args, e = envUji) => execFileSync(cmd, args, { cwd: akar, env: e, stdio: "inherit" });

console.log(`▶ Menyiapkan ${namaDb} & ${path.relative(akar, penyimpanan)}/`);
jalan("dropdb", [...koneksi, "--if-exists", namaDb], pgEnv);
jalan("createdb", [...koneksi, namaDb], pgEnv);
rmSync(penyimpanan, { recursive: true, force: true });
execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: akar, env: envUji, stdio: "ignore" });
execFileSync("npx", ["prisma", "db", "seed"], { cwd: akar, env: { ...envUji, NODE_ENV: "development" }, stdio: "ignore" });

/** Urut alami: fase9 sebelum fase10 (uji dijalankan berurutan karena memakai data hasil uji sebelumnya). */
const urutAlami = (a, b) => a.localeCompare(b, "en", { numeric: true });

let gagal = 0;
for (const f of readdirSync(path.join(akar, "tests")).filter((f) => f.endsWith(".ts")).sort(urutAlami)) {
  console.log(`\n▶ ${f}`);
  try { jalan("npx", ["tsx", path.join("tests", f)]); } catch { gagal++; }
}

if (process.argv.includes("--http")) {
  // Build produksi menonaktifkan integrasi secara bawaan; uji memakai mode SIMULASI untuk semua instansi
  const simulasi = Object.fromEntries(["INTERNAL", "DUKCAPIL", "BSRE", "LABFOR", "PPATK", "KEJAKSAAN", "PENGADILAN", "LPSK", "BAPAS"].map((i) => [`INTEGRASI_${i}_MODE`, "SIMULASI"]));
  // Screening BAP: lapis AI dalam mode SIMULASI (tidak ada pemanggilan Claude API sungguhan saat uji)
  const envHttp = { ...envUji, ...simulasi, AI_SCREENING_MODE: "SIMULASI", CRON_SECRET: "uji-cron-rahasia-0123456789abcdef", NODE_ENV: "production", NEXT_DIST_DIR: ".next-uji", OCR_DATA_DIR: path.join(akar, "data/ocr") };
  console.log("\n▶ Build produksi uji (.next-uji, standalone — sama seperti di hosting)");
  execFileSync("npx", ["next", "build"], { cwd: akar, env: envHttp, stdio: "ignore" });
  // Server mandiri: salin aset statis & public seperti yang dilakukan platform hosting
  const mandiri = path.join(akar, ".next-uji/standalone");
  cpSync(path.join(akar, ".next-uji/static"), path.join(mandiri, ".next-uji/static"), { recursive: true });
  cpSync(path.join(akar, "public"), path.join(mandiri, "public"), { recursive: true });
  const server = spawn("node", [path.join(mandiri, "server.js")], { cwd: mandiri, env: { ...envHttp, PORT: "3100", HOSTNAME: "127.0.0.1" }, stdio: "ignore", detached: true });
  try {
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch("http://127.0.0.1:3100/login")).ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }
    for (const f of readdirSync(path.join(akar, "tests/http")).filter((f) => f.endsWith(".cjs") && !f.startsWith("_")).sort(urutAlami)) {
      console.log(`\n▶ http/${f}`);
      try { jalan("node", [path.join("tests/http", f)], { ...envUji, WEB: akar }); } catch { gagal++; }
    }
  } finally {
    process.kill(-server.pid);
    rmSync(path.join(akar, ".next-uji"), { recursive: true, force: true });
    // `next build` menunjuk next-env.d.ts ke .next-uji — kembalikan ke .next
    const ne = path.join(akar, "next-env.d.ts");
    try { writeFileSync(ne, readFileSync(ne, "utf8").replaceAll(".next-uji/", ".next/")); } catch {}
  }
}
console.log(gagal ? `\n✗ ${gagal} berkas uji gagal` : "\n✓ Semua berkas uji lulus");
process.exit(gagal ? 1 : 0);
