/** Membuka notifikasi: tandai dibaca lalu arahkan ke tautannya (hanya tautan internal). */
import { NextResponse, type NextRequest } from "next/server";
import { ambilSesi } from "@/lib/sesi";
import { db } from "@/lib/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ nid: string }> }) {
  const { nid } = await params;
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") return NextResponse.redirect(new URL("/login", req.url));
  const n = await db.notifikasi.findFirst({ where: { id: nid, penggunaId: sesi.pengguna.id } });
  if (!n) return NextResponse.redirect(new URL("/notifikasi", req.url));
  if (!n.dibaca) await db.notifikasi.update({ where: { id: nid }, data: { dibaca: true } });
  const tujuan = n.tautan && n.tautan.startsWith("/") && !n.tautan.startsWith("//") ? n.tautan : "/notifikasi";
  return NextResponse.redirect(new URL(tujuan, req.url));
}
