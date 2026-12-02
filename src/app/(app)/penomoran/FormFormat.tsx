"use client";

import { useActionState } from "react";
import { ubahFormat } from "./actions";

export function FormFormat({ id, format }: { id: string; format: string }) {
  const [hasil, jalankan, proses] = useActionState(ubahFormat, undefined);
  return (
    <form action={jalankan} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="format" defaultValue={format} className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 font-mono text-xs" aria-label="Format nomor" />
      <button disabled={proses} className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 disabled:opacity-60">Simpan</button>
      {hasil?.galat && <span role="alert" className="w-full text-xs text-red-700">{hasil.galat}</span>}
      {hasil?.ok && <span className="text-xs text-green-700">Tersimpan</span>}
    </form>
  );
}
