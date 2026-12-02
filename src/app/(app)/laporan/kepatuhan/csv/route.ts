import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { laporanKepatuhan } from "@/lib/hak/layanan";
import { batasBulan } from "@/lib/dasbor";

export async function GET(req: NextRequest) {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return new NextResponse("Tidak terautentikasi", { status: 401 });
  if (!["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(sesi.pengguna.peran)) return new NextResponse("Tidak ditemukan", { status: 404 });
  const bulan = req.nextUrl.searchParams.get("bulan") ?? "";
  let b; try { b = batasBulan(bulan); } catch { return new NextResponse("Bulan tidak valid", { status: 400 }); }
  const l = await laporanKepatuhan(sesi.pengguna, b.awal, b.akhir);
  const sel = (v: unknown) => `"${String(v).replaceAll('"', '""')}"`;
  const isi = "﻿" + [["Room", "Pemeriksaan selesai", "Tanpa advokat", "Tanpa rekaman", "Pendamping kurang", "Pemberitahuan keluarga"], ...l.ringkasan.map((r) => [r.room, r.pemeriksaan, r.tanpaAdvokat, r.tanpaRekaman, r.pendampingKurang, r.keluarga])].map((r) => r.map(sel).join(",")).join("\r\n");
  return new NextResponse(isi, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kepatuhan-hak-${bulan}.csv"`, "Cache-Control": "private, no-store" } });
}
