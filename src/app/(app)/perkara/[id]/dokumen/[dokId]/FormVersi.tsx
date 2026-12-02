"use client";

import { useActionState, useEffect, useRef } from "react";
import { EKSTENSI_DITERIMA } from "@/lib/dokumen/deteksi";
import { versiBaruAksi } from "../../berkas/actions";

export function FormVersi({ perkaraId, dokumenId }: { perkaraId: string; dokumenId: string }) {
  const [hasil, kirim, proses] = useActionState(versiBaruAksi, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (hasil?.ok) ref.current?.reset(); }, [hasil]);
  return (
    <form ref={ref} action={kirim} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="perkaraId" value={perkaraId} />
      <input type="hidden" name="dokumenId" value={dokumenId} />
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Catatan perubahan (wajib)</span>
        <input name="catatanPerubahan" required minLength={5} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="mis. Perbaikan tanda tangan saksi halaman 3" />
      </label>
      <label>
        <span className="mb-1 block text-sm font-medium text-slate-700">File versi baru</span>
        <input type="file" name="berkas" required accept={EKSTENSI_DITERIMA} className="block w-full text-sm" />
      </label>
      <div className="sm:col-span-3">
        <button disabled={proses} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-60">{proses ? "Mengunggah…" : "Unggah versi baru"}</button>
      </div>
      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-3">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 sm:col-span-3">{hasil.pesan}</p>}
    </form>
  );
}
