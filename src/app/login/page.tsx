import { redirect } from "next/navigation";
import { ambilSesi } from "@/lib/sesi";
import { daftarAkunDemo, modeDemo } from "@/lib/demo";
import { FormAksi, Isian } from "@/components/FormAksi";
import { masuk } from "./actions";
import { AkunDemo } from "./AkunDemo";

/** Sandi akun contoh hasil seed (prisma/seed) — ditampilkan hanya di mode demo. */
const SANDI_DEMO = process.env.SEED_PASSWORD ?? "Rahasia#2026Dev";

export default async function HalamanLogin() {
  const sesi = await ambilSesi();
  if (sesi?.status === "AKTIF") redirect("/beranda");
  const demo = modeDemo();
  const akun = demo ? await daftarAkunDemo() : [];

  return (
    <>
      <h1 className="text-2xl font-semibold text-slate-900">Masuk ke akun Anda</h1>
      <p className="mb-8 mt-2 text-sm text-slate-500">Gunakan NRP/NIP dan kata sandi yang terdaftar.</p>
      <FormAksi aksi={masuk} tombol="Masuk">
        <Isian label="NRP / NIP / ID pengguna" name="nrp" autoComplete="username" required autoFocus={!demo} />
        <Isian label="Kata sandi" name="kataSandi" type="password" autoComplete="current-password" required />
      </FormAksi>
      {akun.length > 0 && <AkunDemo akun={akun} sandi={SANDI_DEMO} />}
      {demo && akun.length === 0 && (
        <p className="mt-8 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200" data-demo-kosong>
          Mode demo aktif, tetapi akun demo belum ada di database. Jalankan <code className="font-mono text-xs">npx prisma db seed</code> ke database server ini.
        </p>
      )}
    </>
  );
}
