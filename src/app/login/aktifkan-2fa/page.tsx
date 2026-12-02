import { redirect } from "next/navigation";
import { ambilSesi } from "@/lib/sesi";
import { qrAktivasi, siapkanRahasia } from "@/lib/totp";
import { FormAksi, Isian } from "@/components/FormAksi";
import { aktifkan2fa } from "../actions";

export default async function HalamanAktivasi2fa() {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "PERLU_AKTIVASI_2FA") redirect("/login");

  const rahasiaTerenkripsi = await siapkanRahasia(sesi.pengguna.id);
  const { rahasia, qr } = await qrAktivasi(rahasiaTerenkripsi, sesi.pengguna.nrp);

  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold text-slate-900">Aktifkan verifikasi dua langkah</h1>
      <p className="mb-6 text-sm text-slate-500">
        Wajib untuk semua pengguna. Pindai kode QR dengan aplikasi autentikator (Google Authenticator, Microsoft
        Authenticator, dsb.), lalu masukkan kode 6 digit yang muncul.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="Kode QR aktivasi 2FA" className="mx-auto mb-3 h-44 w-44 rounded-xl p-2 ring-1 ring-slate-200" />
      <p className="mb-6 break-all text-center font-mono text-xs text-slate-500">{rahasia}</p>
      <FormAksi aksi={aktifkan2fa} tombol="Aktifkan & masuk">
        <Isian label="Kode" name="kode" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
      </FormAksi>
    </>
  );
}
