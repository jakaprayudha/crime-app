import { redirect } from "next/navigation";
import { ambilSesi } from "@/lib/sesi";
import { FormAksi, Isian } from "@/components/FormAksi";
import { verifikasi2fa } from "../actions";

export default async function HalamanVerifikasi() {
  const sesi = await ambilSesi();
  if (!sesi || sesi.status !== "PERLU_2FA") redirect("/login");

  return (
    <>
      <h1 className="mb-2 mt-1 text-xl font-semibold text-slate-900">Verifikasi dua langkah</h1>
      <p className="mb-6 text-sm text-slate-600">Masukkan 6 digit kode dari aplikasi autentikator Anda.</p>
      <FormAksi aksi={verifikasi2fa} tombol="Verifikasi">
        <Isian label="Kode" name="kode" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
      </FormAksi>
    </>
  );
}
