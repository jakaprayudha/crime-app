"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { simpanEntriAksi } from "./actions";
import { entriKosong, type IsianEntri } from "@/lib/kronologis/isian";

type Props = {
  perkaraId: string;
  entriId?: string;
  awal: IsianEntri;
  pihak: [string, string][];
  unsur: { label: string; unsur: [string, string][] }[];
  dokumen: [string, string][];
};
const kelas = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm";

export function FormEntri({ perkaraId, entriId, awal, pihak, unsur, dokumen }: Props) {
  const [d, setD] = useState<IsianEntri>(awal);
  const [hasil, kirim, proses] = useActionState(simpanEntriAksi, undefined);
  useEffect(() => { if (hasil?.ok && !entriId) setD(entriKosong); }, [hasil, entriId]);
  const set = <K extends keyof IsianEntri>(k: K, v: IsianEntri[K]) => setD((x) => ({ ...x, [k]: v }));
  const alih = (k: "pihakIds" | "unsurIds", id: string) => set(k, d[k].includes(id) ? d[k].filter((x) => x !== id) : [...d[k], id]);
  const peristiwa = d.jalur === "PERISTIWA";

  return (
    <form action={kirim} className="space-y-4">
      <input type="hidden" name="perkaraId" value={perkaraId} />
      {entriId && <input type="hidden" name="entriId" value={entriId} />}
      <input type="hidden" name="payload" value={JSON.stringify(d)} />
      <div className="grid gap-3 sm:grid-cols-4">
        <label>
          <span className="mb-1 block text-sm font-medium text-slate-700">Jalur</span>
          <select className={kelas} value={d.jalur} onChange={(e) => set("jalur", e.target.value as IsianEntri["jalur"])}>
            <option value="PERISTIWA">Peristiwa (apa yang terjadi)</option>
            <option value="PENANGANAN">Penanganan (tindakan penyidik)</option>
          </select>
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium text-slate-700">Waktu</span>
          <input type="datetime-local" className={kelas} value={d.waktuMulai} onChange={(e) => set("waktuMulai", e.target.value)} required />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium text-slate-700">Sampai (bila rentang)</span>
          <input type="datetime-local" className={kelas} value={d.waktuSelesai} onChange={(e) => set("waktuSelesai", e.target.value)} />
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={d.perkiraan} onChange={(e) => set("perkiraan", e.target.checked)} /> Waktu perkiraan</label>
        <label className="sm:col-span-2">
          <span className="mb-1 block text-sm font-medium text-slate-700">Tempat {peristiwa && <span className="text-red-700">*</span>}</span>
          <input className={kelas} value={d.tempat} onChange={(e) => set("tempat", e.target.value)} placeholder="Alamat locus delicti" />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium text-slate-700">Lintang</span>
          <input className={kelas} inputMode="decimal" value={d.lintang} onChange={(e) => set("lintang", e.target.value)} placeholder="-6.2" />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium text-slate-700">Bujur</span>
          <input className={kelas} inputMode="decimal" value={d.bujur} onChange={(e) => set("bujur", e.target.value)} placeholder="106.8" />
        </label>
        <label className="sm:col-span-4">
          <span className="mb-1 block text-sm font-medium text-slate-700">Perbuatan (kata kerja aktif)</span>
          <textarea rows={2} className={kelas} value={d.perbuatan} onChange={(e) => set("perbuatan", e.target.value)} placeholder="mis. Terlapor mengirim tautan phishing melalui WhatsApp kepada korban" required />
        </label>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">Pihak {peristiwa && <span className="text-red-700">*</span>}</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {pihak.map(([id, nama]) => <label key={id} className="flex items-center gap-1.5"><input type="checkbox" checked={d.pihakIds.includes(id)} onChange={() => alih("pihakIds", id)} />{nama}</label>)}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">Unsur pasal yang dibuktikan {peristiwa && <span className="text-red-700">*</span>}</legend>
        <div className="space-y-2 text-sm">
          {unsur.map((g) => (
            <div key={g.label}>
              <p className="text-xs font-semibold text-slate-500">{g.label}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {g.unsur.map(([id, teks]) => <label key={id} className="flex items-center gap-1.5"><input type="checkbox" checked={d.unsurIds.includes(id)} onChange={() => alih("unsurIds", id)} />{teks}</label>)}
              </div>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium text-slate-700">Sumber (BAP / dokumen + halaman) — entri tanpa sumber berstatus “belum didukung bukti”</legend>
        {d.sumber.map((s, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_6rem_1fr_auto]">
            <select className={kelas} value={s.dokumenId} onChange={(e) => set("sumber", d.sumber.map((x, j) => (j === i ? { ...x, dokumenId: e.target.value } : x)))}>
              <option value="">— dokumen —</option>
              {dokumen.map(([id, judul]) => <option key={id} value={id}>{judul}</option>)}
            </select>
            <input className={kelas} placeholder="hlm." value={s.halaman} onChange={(e) => set("sumber", d.sumber.map((x, j) => (j === i ? { ...x, halaman: e.target.value } : x)))} />
            <input className={kelas} placeholder="kutipan singkat (opsional)" value={s.kutipan} onChange={(e) => set("sumber", d.sumber.map((x, j) => (j === i ? { ...x, kutipan: e.target.value } : x)))} />
            <button type="button" className="text-xs text-red-700 underline" onClick={() => set("sumber", d.sumber.filter((_, j) => j !== i))}>hapus</button>
          </div>
        ))}
        <button type="button" disabled={!dokumen.length} className="rounded-md border border-slate-300 px-3 py-1 text-sm disabled:opacity-50" onClick={() => set("sumber", [...d.sumber, { dokumenId: "", halaman: "", kutipan: "" }])}>
          + Sumber
        </button>
        {!dokumen.length && <p className="text-xs text-slate-500">Belum ada dokumen di berkas. Unggah BAP/dokumen di tab Berkas agar dapat dijadikan sumber.</p>}
      </fieldset>

      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{hasil.pesan}</p>}
      <div className="flex items-center gap-3">
        <button disabled={proses} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{proses ? "Menyimpan…" : entriId ? "Simpan perubahan" : "Tambah entri"}</button>
        {entriId && <Link href={`/perkara/${perkaraId}/kronologis`} className="text-sm underline">Batal</Link>}
      </div>
    </form>
  );
}
