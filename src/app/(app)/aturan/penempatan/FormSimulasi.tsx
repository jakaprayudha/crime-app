"use client";

import { useActionState } from "react";
import { Area, Centang, Isian } from "@/components/FormAksi";
import { simulasiAturan } from "./simulasi";

export function FormSimulasi({ setId }: { setId: string }) {
  const [r, jalankan, proses] = useActionState(simulasiAturan, undefined);
  return (
    <form action={jalankan} className="space-y-3">
      <input type="hidden" name="setId" value={setId} />
      <Area label="Judul + uraian kejadian" name="teks" rows={3} placeholder="mis. Korban tertipu jual beli via marketplace…" />
      <Area label="Pasal (satu per baris, KODE_UU:nomor)" name="pasal" rows={2} placeholder={"KUHP_BARU:492\nUU_ITE:30 jo. 46"} />
      <div className="grid gap-2 sm:grid-cols-3">
        <Centang label="Bukti elektronik sarana utama" name="bukti" />
        <Centang label="Indikasi aliran dana" name="aliranDana" />
        <Centang label="Korban anak" name="korbanAnak" />
        <Centang label="Korban kekerasan seksual" name="kekerasanSeksual" />
        <Centang label="Tersangka penyelenggara negara" name="penyelenggara" />
        <Centang label="Tersangka korporasi" name="korporasi" />
      </div>
      <Isian label="Nilai kerugian (Rp)" name="kerugian" inputMode="numeric" />
      <button disabled={proses} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">{proses ? "Menghitung…" : "Jalankan simulasi"}</button>
      {r?.galat && <p role="alert" className="text-sm text-red-700">{r.galat}</p>}
      {r?.hasil && (
        <div className="space-y-2 rounded-md bg-slate-50 p-3 text-sm">
          <p>
            <b>{r.hasil.perluTriase ? "→ Antrean triase" : `→ ${r.hasil.jenisUtama}`}</b> · keyakinan {Math.round(r.hasil.keyakinan * 100)}%
            {r.hasil.pendukung.length > 0 && ` · pendukung: ${r.hasil.pendukung.join(", ")}`}
          </p>
          <p className="text-slate-600">{r.alasan}</p>
          <ul className="list-disc pl-5 text-xs text-slate-600">
            {r.hasil.perJenis.map((s) => <li key={s.jenis}>{s.jenis}: utama {s.utama}, pendukung {s.pendukung}</li>)}
          </ul>
        </div>
      )}
    </form>
  );
}
