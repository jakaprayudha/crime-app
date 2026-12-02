import { authenticator } from "otplib";
import QRCode from "qrcode";
import { db } from "./db";
import { dekripsi, enkripsi } from "./enkripsi";

authenticator.options = { window: 1 }; // toleransi ±30 detik

export const NAMA_PENERBIT = "Berkas Perkara";

export function buatRahasiaTerenkripsi(): string {
  return enkripsi(authenticator.generateSecret());
}

export function cekKode(rahasiaTerenkripsi: string, kode: string): boolean {
  const bersih = kode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(bersih)) return false;
  return authenticator.check(bersih, dekripsi(rahasiaTerenkripsi));
}

export async function qrAktivasi(rahasiaTerenkripsi: string, akun: string) {
  const rahasia = dekripsi(rahasiaTerenkripsi);
  const uri = authenticator.keyuri(akun, NAMA_PENERBIT, rahasia);
  return { rahasia, qr: await QRCode.toDataURL(uri) };
}

/** Menyiapkan rahasia TOTP (belum aktif) bila belum ada. Bukan Server Action — hanya dipanggil dari server. */
export async function siapkanRahasia(penggunaId: string): Promise<string> {
  const p = await db.pengguna.findUniqueOrThrow({ where: { id: penggunaId } });
  if (p.totpSecret && !p.totpAktif) return p.totpSecret;
  const rahasia = buatRahasiaTerenkripsi();
  await db.pengguna.update({ where: { id: p.id }, data: { totpSecret: rahasia } });
  return rahasia;
}
