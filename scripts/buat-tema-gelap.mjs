/**
 * Menghasilkan src/app/tema-gelap.css: mode gelap dengan memetakan ulang variabel palet Tailwind,
 * sehingga kelas yang sudah ada (bg-slate-50, text-red-700, ring-amber-200, …) otomatis berganti warna
 * tanpa menambah `dark:` di tiap halaman.
 *
 *   node scripts/buat-tema-gelap.mjs
 *
 * Aturan pemetaan (mode gelap):
 *  - slate/gray/zinc/neutral/stone: skala dibalik dengan nilai khusus (latar gelap kebiruan, teks terang)
 *  - warna lain: 50–300 = campuran warna-500 dengan permukaan gelap (rona lembut), 400–600 tetap,
 *    700–950 = kebalikan terang (700→300, 800→200, 900→100, 950→50) agar teks berwarna tetap terbaca
 *  - .skema-asli mengembalikan palet terang untuk subpohonnya (label cetak, panel bergradasi)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const akar = path.resolve(import.meta.dirname, "..");
const temaTw = readFileSync(path.join(akar, "node_modules/tailwindcss/theme.css"), "utf8");
const globals = readFileSync(path.join(akar, "src/app/globals.css"), "utf8");

const warna = {};
for (const [, fam, shade, nilai] of [...temaTw.matchAll(/--color-([a-z]+)-(\d+):\s*([^;]+);/g), ...globals.matchAll(/--color-(brand)-(\d+):\s*([^;]+);/g)]) {
  (warna[fam] ??= {})[shade] = nilai.trim();
}
const NETRAL = ["slate", "gray", "zinc", "neutral", "stone"];
const PERMUKAAN_GELAP = "oklch(0.215 0.02 264)";

// Skala netral gelap: kunci = kelas yang dipakai halaman, nilai = warna yang tampil
const netralGelap = (hue) => ({
  50: `oklch(0.165 0.018 ${hue})`, // latar halaman
  100: `oklch(0.255 0.022 ${hue})`, // hover / latar sekunder
  200: `oklch(0.3 0.022 ${hue})`, // garis tepi
  300: `oklch(0.38 0.024 ${hue})`,
  400: `oklch(0.56 0.025 ${hue})`,
  500: `oklch(0.66 0.022 ${hue})`, // teks redup
  600: `oklch(0.75 0.018 ${hue})`,
  700: `oklch(0.84 0.012 ${hue})`,
  800: `oklch(0.9 0.008 ${hue})`,
  900: `oklch(0.95 0.005 ${hue})`, // teks utama
  950: `oklch(0.98 0.003 ${hue})`,
});

const baris = [];
for (const [fam, skala] of Object.entries(warna)) {
  if (NETRAL.includes(fam)) {
    for (const [s, v] of Object.entries(netralGelap(fam === "slate" ? 264 : 260))) if (skala[s]) baris.push(`--color-${fam}-${s}: ${v};`);
    continue;
  }
  const dasar = skala["500"];
  if (!dasar) continue;
  const campur = { 50: 16, 100: 24, 200: 36, 300: 52 };
  for (const [s, persen] of Object.entries(campur)) if (skala[s]) baris.push(`--color-${fam}-${s}: color-mix(in srgb, ${dasar} ${persen}%, ${PERMUKAAN_GELAP});`);
  const balik = { 700: "300", 800: "200", 900: "100", 950: "50" };
  for (const [s, ke] of Object.entries(balik)) if (skala[s] && skala[ke]) baris.push(`--color-${fam}-${s}: ${skala[ke]};`);
}
const varGelap = [
  `--color-permukaan: ${PERMUKAAN_GELAP};`,
  `--color-permukaan-naik: oklch(0.25 0.022 264);`,
  "--shadow-kartu: 0 1px 2px 0 rgb(0 0 0 / 0.3);",
  "--shadow-angkat: 0 8px 24px -6px rgb(0 0 0 / 0.55);",
  "color-scheme: dark;",
  ...baris,
];

// Palet terang asli untuk .skema-asli
const asli = ["--color-permukaan: #fff;", "--color-permukaan-naik: #fff;", "color-scheme: light;"];
for (const [fam, skala] of Object.entries(warna)) for (const [s, v] of Object.entries(skala)) asli.push(`--color-${fam}-${s}: ${v};`);

const blok = (sel, isi) => `${sel} {\n  ${isi.join("\n  ")}\n}\n`;
const css = `/* DIHASILKAN oleh scripts/buat-tema-gelap.mjs — jangan diubah manual. */
@media (prefers-color-scheme: dark) {
${blok(':root:not([data-tema="terang"])', varGelap).replace(/^/gm, "  ")}}
${blok(':root[data-tema="gelap"]', varGelap)}
${blok(".skema-asli", asli)}`;
writeFileSync(path.join(akar, "src/app/tema-gelap.css"), css);
console.log(`tema-gelap.css: ${baris.length} variabel gelap, ${asli.length} variabel asli`);
