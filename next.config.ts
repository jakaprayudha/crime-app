import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Build uji terpisah (NEXT_DIST_DIR=.next-uji) agar tidak bentrok dengan `next dev` yang sedang berjalan
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Paket dengan WASM/native/worker: jangan dibundel
  serverExternalPackages: ["tesseract.js", "pdfjs-dist", "@napi-rs/canvas", "pdf-lib", "exceljs", "nodemailer"],
  experimental: {
    // Unggahan dokumen berkas (batas aplikasi: UKURAN_MAKS_MB, default 25 MB)
    serverActions: { bodySizeLimit: "30mb" },
  },
};

export default nextConfig;
