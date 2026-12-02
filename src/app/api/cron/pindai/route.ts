/**
 * Pemicu cron lewat HTTP (untuk hosting tanpa akses menjalankan skrip, mis. Cron Jobs di hPanel Hostinger):
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/pindai
 * Menjalankan pemindaian tenggat RTLS, masa tahanan, barang bukti, Ahli, kiriman email/SMS, dan sisa antrean OCR.
 * Tanpa CRON_SECRET (≥ 24 karakter) endpoint ini nonaktif.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { pindaiTenggat } from "@/lib/rtls/layanan";
import { pindaiTahanan } from "@/lib/tahanan/layanan";
import { pindaiBarangBukti } from "@/lib/barang-bukti/layanan";
import { pindaiAhli } from "@/lib/ahli/layanan";
import { prosesKiriman } from "@/lib/kanal/kirim";
import { prosesAntreanOcr } from "@/lib/dokumen/layanan";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function sah(req: Request) {
  const rahasia = process.env.CRON_SECRET ?? "";
  if (rahasia.length < 24) return false;
  const dari = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "") || (new URL(req.url).searchParams.get("kunci") ?? "");
  const a = Buffer.from(dari), b = Buffer.from(rahasia);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!sah(req)) return NextResponse.json({ galat: "tidak berwenang" }, { status: 401 });
  const hasil: Record<string, unknown> = {};
  const langkah: [string, () => Promise<unknown>][] = [
    ["rtls", () => pindaiTenggat()],
    ["tahanan", () => pindaiTahanan()],
    ["barangBukti", () => pindaiBarangBukti()],
    ["ahli", () => pindaiAhli()],
    ["kiriman", () => prosesKiriman()],
    ["ocr", () => prosesAntreanOcr(5)],
  ];
  for (const [nama, fn] of langkah) {
    try { hasil[nama] = (await fn()) ?? "ok"; } catch (e) { console.error("cron", nama, e); hasil[nama] = { galat: (e as Error).message.slice(0, 200) }; }
  }
  return NextResponse.json({ ok: true, waktu: new Date().toISOString(), hasil });
}
