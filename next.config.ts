import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build uji terpisah (NEXT_DIST_DIR=.next-uji) agar tidak bentrok dengan `next dev` yang sedang berjalan
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Server mandiri (dipakai Hostinger Node.js Web App & VPS): `node <distDir>/standalone/server.js`
  // (Vercel memakai format build-nya sendiri — standalone hanya di luar Vercel)
  output: process.env.VERCEL ? undefined : "standalone",
  // Paket dengan WASM/native/worker: jangan dibundel
  serverExternalPackages: ["tesseract.js", "pdfjs-dist", "@napi-rs/canvas", "pdf-lib", "exceljs", "nodemailer"],
  // Berkas yang dibaca dari disk saat runtime (process.cwd()) & berkas worker/WASM yang tidak terlacak otomatis
  outputFileTracingIncludes: {
    "/**": [
      "./data/hukum/**/*",
      "./data/berkas/**/*",
      "./data/organisasi/**/*",
      "./node_modules/tesseract.js/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
      "./node_modules/@napi-rs/canvas*/**/*",
      "./node_modules/.prisma/client/**/*",
      // Dependensi tidak langsung exceljs yang memuat require.mjs lewat "exports" (tidak terlacak otomatis)
      "./node_modules/async-function/**/*",
      "./node_modules/generator-function/**/*",
    ],
  },
  experimental: {
    // Unggahan dokumen berkas (batas aplikasi: UKURAN_MAKS_MB, default 25 MB)
    serverActions: { bodySizeLimit: "30mb" },
  },
};

export default nextConfig;
