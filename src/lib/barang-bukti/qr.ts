/** QR label barang bukti: berisi URL halaman pindai (/bb/<label>) — dibuka kamera ponsel saat serah terima (BB-02). */
import QRCode from "qrcode";
import { headers } from "next/headers";

export async function asalAplikasi() {
  if (process.env.URL_APLIKASI) return process.env.URL_APLIKASI.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}

export async function qrLabel(label: string) {
  const url = `${await asalAplikasi()}/bb/${encodeURIComponent(label)}`;
  return { url, svg: await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1 }) };
}
