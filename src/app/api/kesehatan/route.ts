/**
 * Pemeriksaan kesehatan deploy (publik, tanpa rahasia): versi yang berjalan, koneksi database,
 * mode demo, driver penyimpanan, dan validitas kunci enkripsi. Galat database hanya ditampilkan kodenya.
 */
import { NextResponse } from "next/server";
import { db, sumberUrlDatabase } from "@/lib/db";
import { env } from "@/lib/env";
import { AKUN_DEMO, modeDemo } from "@/lib/demo";
import { driverPenyimpanan } from "@/lib/penyimpanan";
import { modeAi } from "@/lib/otomasi/ai";

export const dynamic = "force-dynamic";

export async function GET() {
  let database: string = "ok", akunDemo: number | null = null, migrasi: number | null = null;
  try {
    akunDemo = await db.pengguna.count({ where: { nrp: { in: AKUN_DEMO.map((a) => a.nrp) }, aktif: true } });
    migrasi = Number((await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL`))[0]?.n ?? 0);
  } catch (e) {
    const kode = (e as { code?: string; errorCode?: string }).code ?? (e as { errorCode?: string }).errorCode;
    database = `galat${kode ? ` ${kode}` : ""}`;
  }
  const kunci = Buffer.from(env("KUNCI_ENKRIPSI") ?? "", "base64").length === 32;
  return NextResponse.json({
    ok: database === "ok" && kunci,
    versi: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    database, sumberDatabase: sumberUrlDatabase() ?? "TIDAK ADA — hubungkan Neon (Storage) ke environment ini", migrasi, akunDemo,
    modeDemo: modeDemo(),
    kunciEnkripsi: kunci ? "valid" : "tidak valid / belum diatur",
    penyimpanan: driverPenyimpanan(),
    ai: modeAi(),
  });
}
