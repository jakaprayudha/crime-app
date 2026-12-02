"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { HasilAksi } from "@/lib/form";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { ambilSesi, buatSesi, hapusSesi, naikkanSesi, wajib2fa } from "@/lib/sesi";
import { cekKode } from "@/lib/totp";
import { AKUN_DEMO, modeDemo } from "@/lib/demo";

export type HasilForm = HasilAksi;

const MAKS_GAGAL = 5;
// Hash pembanding untuk ID yang tidak dikenal, agar waktu respons sama (mencegah enumerasi akun).
const HASH_DUMMY = bcrypt.hashSync("dummy-pembanding", 12);
const MENIT_KUNCI = 15;

async function tambahGagal(penggunaId: string, gagalSekarang: number) {
  const gagal = gagalSekarang + 1;
  const kunci = gagal >= MAKS_GAGAL;
  await db.pengguna.update({
    where: { id: penggunaId },
    data: {
      gagalLogin: kunci ? 0 : gagal,
      terkunciSampai: kunci ? new Date(Date.now() + MENIT_KUNCI * 60_000) : undefined,
    },
  });
  if (kunci) await catatAudit({ aksi: "AKUN_TERKUNCI", penggunaId, objekJenis: "Pengguna", objekId: penggunaId });
}

const skemaMasuk = z.object({
  nrp: z.string().trim().min(1, "ID pengguna wajib diisi"),
  kataSandi: z.string().min(1, "Kata sandi wajib diisi"),
});

export async function masuk(_: HasilForm, form: FormData): Promise<HasilForm> {
  const data = skemaMasuk.safeParse(Object.fromEntries(form));
  if (!data.success) return { galat: data.error.issues[0].message };

  const p = await db.pengguna.findUnique({ where: { nrp: data.data.nrp } });
  const galatUmum = { galat: "ID pengguna atau kata sandi salah." };

  if (!p || !p.aktif) {
    await bcrypt.compare(data.data.kataSandi, HASH_DUMMY);
    await catatAudit({ aksi: "LOGIN_GAGAL", detail: { nrp: data.data.nrp, alasan: "tidak dikenal" } });
    return galatUmum;
  }
  if (p.terkunciSampai && p.terkunciSampai > new Date()) {
    await catatAudit({ aksi: "LOGIN_DITOLAK_TERKUNCI", penggunaId: p.id });
    return { galat: `Akun terkunci sementara karena terlalu banyak percobaan. Coba lagi setelah ${MENIT_KUNCI} menit.` };
  }
  if (!(await bcrypt.compare(data.data.kataSandi, p.kataSandiHash))) {
    await tambahGagal(p.id, p.gagalLogin);
    await catatAudit({ aksi: "LOGIN_GAGAL", penggunaId: p.id, detail: { alasan: "kata sandi salah" } });
    return galatUmum;
  }

  await hapusSesi();
  if (p.totpAktif) {
    await buatSesi(p.id, "PERLU_2FA");
    await catatAudit({ aksi: "LOGIN_SANDI_BENAR", penggunaId: p.id });
    redirect("/login/verifikasi");
  }
  if (wajib2fa()) {
    await buatSesi(p.id, "PERLU_AKTIVASI_2FA");
    await catatAudit({ aksi: "LOGIN_SANDI_BENAR", penggunaId: p.id, detail: { lanjut: "aktivasi 2FA" } });
    redirect("/login/aktifkan-2fa");
  }
  await naikkanSesi(p.id);
  await catatAudit({ aksi: "LOGIN_BERHASIL", penggunaId: p.id, detail: { tanpa2fa: true } });
  redirect("/beranda");
}

export async function verifikasi2fa(_: HasilForm, form: FormData): Promise<HasilForm> {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "PERLU_2FA") redirect("/login");
  const p = sesi.pengguna;
  if (p.terkunciSampai && p.terkunciSampai > new Date()) {
    await hapusSesi();
    return { galat: "Akun terkunci sementara. Silakan masuk ulang nanti." };
  }
  if (!p.totpSecret || !cekKode(p.totpSecret, String(form.get("kode") ?? ""))) {
    await tambahGagal(p.id, p.gagalLogin);
    await catatAudit({ aksi: "2FA_GAGAL", penggunaId: p.id });
    return { galat: "Kode tidak valid." };
  }
  await naikkanSesi(p.id);
  await catatAudit({ aksi: "LOGIN_BERHASIL", penggunaId: p.id });
  redirect("/beranda");
}

export async function aktifkan2fa(_: HasilForm, form: FormData): Promise<HasilForm> {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "PERLU_AKTIVASI_2FA") redirect("/login");
  const p = sesi.pengguna;
  if (!p.totpSecret || !cekKode(p.totpSecret, String(form.get("kode") ?? ""))) {
    await catatAudit({ aksi: "AKTIVASI_2FA_GAGAL", penggunaId: p.id });
    return { galat: "Kode tidak cocok. Pastikan jam di ponsel sudah benar, lalu coba lagi." };
  }
  await db.pengguna.update({ where: { id: p.id }, data: { totpAktif: true } });
  await catatAudit({ aksi: "2FA_DIAKTIFKAN", penggunaId: p.id, objekJenis: "Pengguna", objekId: p.id });
  await naikkanSesi(p.id);
  await catatAudit({ aksi: "LOGIN_BERHASIL", penggunaId: p.id });
  redirect("/beranda");
}

/** Masuk cepat dengan akun contoh (mode demo saja): tanpa sandi & 2FA, tetap tercatat di log audit. */
export async function masukDemo(_: HasilForm, form: FormData): Promise<HasilForm> {
  if (!modeDemo()) return { galat: "Mode demo tidak aktif." };
  const nrp = String(form.get("nrp") ?? "");
  if (!AKUN_DEMO.some((a) => a.nrp === nrp)) return { galat: "Akun demo tidak dikenal." };
  const p = await db.pengguna.findUnique({ where: { nrp } });
  if (!p || !p.aktif) return { galat: "Akun demo belum ada. Jalankan `npx prisma db seed`." };
  await naikkanSesi(p.id);
  await catatAudit({ aksi: "LOGIN_DEMO", penggunaId: p.id, detail: { tanpa2fa: true, tanpaSandi: true } });
  redirect("/beranda");
}

export async function keluar() {
  const sesi = await ambilSesi();
  if (sesi) await catatAudit({ aksi: "LOGOUT", penggunaId: sesi.pengguna.id });
  await hapusSesi();
  redirect("/login");
}
