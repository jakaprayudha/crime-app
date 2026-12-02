/** Sinkronisasi satu draf luring (multipart: field "draf" JSON + opsional file "berkas"). */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { terimaDraf } from "@/lib/luring/sinkron";

export async function POST(req: NextRequest) {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return NextResponse.json({ galat: "Tidak terautentikasi" }, { status: 401 });
  if (req.headers.get("origin") && new URL(req.headers.get("origin")!).host !== req.headers.get("host")) return NextResponse.json({ galat: "Asal permintaan tidak sah" }, { status: 403 });
  const f = await req.formData();
  let draf: unknown;
  try { draf = JSON.parse(String(f.get("draf") ?? "")); } catch { return NextResponse.json({ status: "DITOLAK", alasan: "Draf tidak terbaca" }, { status: 400 }); }
  const file = f.get("berkas");
  const berkas = file instanceof File && file.size ? { nama: file.name, isi: Buffer.from(await file.arrayBuffer()) } : null;
  const r = await terimaDraf(sesi.pengguna, draf, berkas);
  return NextResponse.json(r, { status: r.status === "DITERIMA" || r.status === "SUDAH" ? 200 : r.status === "KONFLIK" ? 409 : 422 });
}
