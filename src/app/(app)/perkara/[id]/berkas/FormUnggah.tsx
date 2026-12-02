"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { EKSTENSI_DITERIMA } from "@/lib/dokumen/deteksi";
import { unggahAksi } from "./actions";

type Jenis = { kode: string; nama: string; bagian: string; perluPihak: boolean };
const kelas = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm";

export function FormUnggah({ perkaraId, jenis, bagian, pihak, ukuranMaksMb }: { perkaraId: string; jenis: Jenis[]; bagian: [string, string][]; pihak: [string, string][]; ukuranMaksMb: number }) {
  const [hasil, kirim, proses] = useActionState(unggahAksi, undefined);
  const [kode, setKode] = useState("");
  const ref = useRef<HTMLFormElement>(null);
  const dipilih = jenis.find((j) => j.kode === kode);
  useEffect(() => {
    if (hasil?.ok) { ref.current?.reset(); setKode(""); }
  }, [hasil]);
  return (
    <form ref={ref} action={kirim} className="grid gap-3 sm:grid-cols-6">
      <input type="hidden" name="perkaraId" value={perkaraId} />
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Jenis dokumen</span>
        <select name="jenisKode" required className={kelas} value={kode} onChange={(e) => setKode(e.target.value)}>
          <option value="">— pilih —</option>
          {bagian.map(([b, label]) => (
            <optgroup key={b} label={label}>
              {jenis.filter((j) => j.bagian === b).map((j) => <option key={j.kode} value={j.kode}>{j.nama}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="sm:col-span-4">
        <span className="mb-1 block text-sm font-medium text-slate-700">Judul</span>
        <input name="judul" required minLength={3} className={kelas} placeholder="mis. BAP Saksi Wahyu Hidayat" />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Nomor surat</span>
        <input name="nomorSurat" className={kelas} placeholder="boleh kosong — dibaca dari OCR" />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Tanggal dokumen</span>
        <input type="date" name="tanggalDokumen" className={kelas} />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Pihak {dipilih?.perluPihak && <span className="text-red-700">*</span>}</span>
        <select name="pihakId" className={kelas} required={dipilih?.perluPihak}>
          <option value="">—</option>
          {pihak.map(([id, nama]) => <option key={id} value={id}>{nama}</option>)}
        </select>
      </label>
      <label className="sm:col-span-4">
        <span className="mb-1 block text-sm font-medium text-slate-700">File (PDF, PNG, JPG, TXT, DOCX, XLSX — maks. {ukuranMaksMb} MB)</span>
        <input type="file" name="berkas" required accept={EKSTENSI_DITERIMA} className="block w-full text-sm" />
      </label>
      <div className="flex items-end sm:col-span-2">
        <button disabled={proses} className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{proses ? "Mengunggah…" : "Unggah"}</button>
      </div>
      <p className="text-xs text-slate-500 sm:col-span-6">
        File disimpan terenkripsi dengan sidik SHA-256. Bila tanggal/nomor dikosongkan, sistem mencoba membacanya dari hasil OCR (ditandai agar diperiksa).
      </p>
      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-6">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 sm:col-span-6">{hasil.pesan}</p>}
    </form>
  );
}
