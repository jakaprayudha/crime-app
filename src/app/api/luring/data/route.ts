import { NextResponse } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { dataLuring } from "@/lib/luring/sinkron";

export async function GET() {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return NextResponse.json({ galat: "Tidak terautentikasi" }, { status: 401 });
  if (!["PENYIDIK", "KANIT"].includes(sesi.pengguna.peran)) return NextResponse.json({ galat: "Tidak diizinkan" }, { status: 403 });
  return NextResponse.json(await dataLuring(sesi.pengguna), { headers: { "Cache-Control": "private, no-store" } });
}
