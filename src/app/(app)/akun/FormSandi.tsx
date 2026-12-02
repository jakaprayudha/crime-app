"use client";

import { useActionState } from "react";
import { Isian } from "@/components/FormAksi";
import { gantiKataSandi } from "./actions";

export function FormSandi() {
  const [hasil, jalankan, proses] = useActionState(gantiKataSandi, undefined);
  return (
    <form action={jalankan} className="space-y-4">
      <Isian label="Kata sandi lama" name="lama" type="password" autoComplete="current-password" required />
      <Isian label="Kata sandi baru (min. 12 karakter, huruf besar, kecil, angka)" name="baru" type="password" autoComplete="new-password" required />
      <Isian label="Ulangi kata sandi baru" name="ulang" type="password" autoComplete="new-password" required />
      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">Kata sandi berhasil diganti.</p>}
      <button disabled={proses} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60">
        {proses ? "Menyimpan…" : "Ganti kata sandi"}
      </button>
    </form>
  );
}
