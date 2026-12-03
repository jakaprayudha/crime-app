import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import type { Peran, Pengguna, StatusSesi } from "@prisma/client";
import { db } from "./db";
import { catatAudit, infoKlien } from "./audit";
import { envBool } from "./env";

export const NAMA_COOKIE = "bp_sesi";
const JAM_SESI = Number(process.env.SESSION_HOURS ?? 8);
const MENIT_SESI_SEMENTARA = 10; // sesi tahap 2FA

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function wajib2fa() {
  return envBool("WAJIB_2FA", true);
}

/** Membuat sesi baru dan memasang cookie. Hanya bisa dipanggil dari Server Action / Route Handler. */
export async function buatSesi(penggunaId: string, status: StatusSesi) {
  const token = randomBytes(32).toString("base64url");
  const { ip, userAgent } = await infoKlien();
  const menit = status === "AKTIF" ? JAM_SESI * 60 : MENIT_SESI_SEMENTARA;
  const kedaluwarsa = new Date(Date.now() + menit * 60_000);
  await db.sesi.create({ data: { id: hash(token), penggunaId, status, ip, userAgent, kedaluwarsa } });
  (await cookies()).set(NAMA_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: kedaluwarsa,
  });
}

export type SesiLengkap = { id: string; status: StatusSesi; pengguna: Pengguna };

export async function ambilSesi(): Promise<SesiLengkap | null> {
  const token = (await cookies()).get(NAMA_COOKIE)?.value;
  if (!token) return null;
  const sesi = await db.sesi.findUnique({ where: { id: hash(token) }, include: { pengguna: true } });
  if (!sesi || sesi.kedaluwarsa < new Date() || !sesi.pengguna.aktif) return null;
  return sesi;
}

/** Menghapus sesi saat ini (sekaligus cookie). */
export async function hapusSesi() {
  const jar = await cookies();
  const token = jar.get(NAMA_COOKIE)?.value;
  if (token) await db.sesi.deleteMany({ where: { id: hash(token) } });
  jar.delete(NAMA_COOKIE);
}

/** Naikkan sesi ke AKTIF dengan token baru (mencegah session fixation). */
export async function naikkanSesi(penggunaId: string) {
  await hapusSesi();
  await buatSesi(penggunaId, "AKTIF");
  await db.pengguna.update({
    where: { id: penggunaId },
    data: { gagalLogin: 0, terkunciSampai: null, loginTerakhir: new Date() },
  });
}

/** Untuk Server Action: pastikan sesi AKTIF (dan peran sesuai). */
export async function wajibLogin(peran?: Peran[]): Promise<Pengguna> {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "AKTIF") redirect("/login");
  if (peran && !peran.includes(sesi.pengguna.peran)) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: sesi.pengguna.id });
    throw new Error("Akses ditolak");
  }
  return sesi.pengguna;
}

/** Ambil sesi AKTIF; bila belum, arahkan ke langkah login yang sesuai. */
export async function sesiAktifAtauArahkan(): Promise<SesiLengkap> {
  const sesi = await ambilSesi();
  if (!sesi) redirect("/login");
  if (sesi.status === "PERLU_2FA") redirect("/login/verifikasi");
  if (sesi.status === "PERLU_AKTIVASI_2FA") redirect("/login/aktifkan-2fa");
  return sesi;
}

/** Untuk halaman: cek login + peran, lalu catat LIHAT_HALAMAN ke log audit. */
export async function bukaHalaman(path: string, peran?: Peran[]): Promise<Pengguna> {
  const p = (await sesiAktifAtauArahkan()).pengguna;
  if (peran && !peran.includes(p.peran)) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, detail: { path } });
    redirect("/beranda?ditolak=1");
  }
  await catatAudit({ aksi: "LIHAT_HALAMAN", penggunaId: p.id, detail: { path } });
  return p;
}
