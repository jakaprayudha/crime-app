import { redirect } from "next/navigation";
import { ambilSesi } from "@/lib/sesi";
import { FormAksi, Isian } from "@/components/FormAksi";
import { masuk } from "./actions";

export default async function HalamanLogin() {
  const sesi = await ambilSesi();
  if (sesi?.status === "AKTIF") redirect("/beranda");

  return (
    <>
      <h1 className="mb-6 mt-1 text-xl font-semibold text-slate-900">Masuk</h1>
      <FormAksi aksi={masuk} tombol="Masuk">
        <Isian label="NRP / NIP / ID pengguna" name="nrp" autoComplete="username" required autoFocus />
        <Isian label="Kata sandi" name="kataSandi" type="password" autoComplete="current-password" required />
      </FormAksi>
    </>
  );
}
