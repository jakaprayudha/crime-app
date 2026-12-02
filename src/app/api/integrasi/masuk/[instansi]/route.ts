/**
 * Titik masuk data dari instansi (fase 15). Wajib header X-Waktu & X-Tanda-Tangan = HMAC-SHA256(rahasia, waktu + "." + body).
 * Pesan yang sah hanya DITAHAN; petugas menerapkannya di tab Integrasi perkara.
 */
import { NextResponse, type NextRequest } from "next/server";
import { GalatIntegrasi, INSTANSI, terimaPesanMasuk, type Instansi } from "@/lib/integrasi/layanan";

export async function POST(req: NextRequest, { params }: { params: Promise<{ instansi: string }> }) {
  const i = (await params).instansi.toUpperCase() as Instansi;
  if (!(i in INSTANSI)) return NextResponse.json({ galat: "Instansi tidak dikenal" }, { status: 404 });
  const body = await req.text();
  if (body.length > 20 * 1048576) return NextResponse.json({ galat: "Terlalu besar" }, { status: 413 });
  try {
    const p = await terimaPesanMasuk(i, req.headers.get("x-waktu") ?? "", req.headers.get("x-tanda-tangan") ?? "", body);
    return NextResponse.json({ diterima: true, id: p.id }, { status: 202 });
  } catch (e) {
    if (e instanceof GalatIntegrasi || e instanceof SyntaxError) return NextResponse.json({ galat: (e as Error).message }, { status: /Tanda tangan|jendela/.test((e as Error).message) ? 401 : 422 });
    throw e;
  }
}
