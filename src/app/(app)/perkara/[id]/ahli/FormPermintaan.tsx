"use client";

import { useActionState, useState } from "react";
import { buatAksi } from "./actions";

type Props = {
  perkaraId: string;
  ahli: { id: string; label: string; bidang: string[]; catatan: string | null }[];
  bidang: { kode: string; nama: string; templat: string[]; saran: boolean }[];
  unsur: { label: string; unsur: [string, string][] }[];
  tindakan: [string, string][];
};
type Q = { teks: string; unsurIds: string[] };
const kelas = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm";

/** US-04: setiap pertanyaan wajib tertaut minimal satu unsur pasal; templat per bidang (A-02). */
export function FormPermintaan({ perkaraId, ahli, bidang, unsur, tindakan }: Props) {
  const [hasil, kirim, proses] = useActionState(buatAksi, undefined);
  const [bidangKode, setBidang] = useState(bidang.find((b) => b.saran)?.kode ?? bidang[0]?.kode ?? "");
  const [ahliId, setAhli] = useState("");
  const [alasan, setAlasan] = useState("");
  const [biaya, setBiaya] = useState("");
  const [tindakanRtlsId, setTindakan] = useState("");
  const [qs, setQs] = useState<Q[]>([{ teks: "", unsurIds: [] }]);
  const b = bidang.find((x) => x.kode === bidangKode);
  const pilihanAhli = ahli.filter((a) => a.bidang.includes(bidangKode));
  const ubahQ = (i: number, v: Partial<Q>) => setQs((x) => x.map((q, j) => (j === i ? { ...q, ...v } : q)));
  const payload = JSON.stringify({ ahliId, bidangKode, alasan, biaya, tindakanRtlsId, pertanyaan: qs.filter((q) => q.teks.trim()) });

  return (
    <form action={kirim} className="space-y-4">
      <input type="hidden" name="perkaraId" value={perkaraId} />
      <input type="hidden" name="payload" value={payload} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="mb-1 block text-sm font-medium text-slate-700">Bidang Ahli</span>
          <select className={kelas} value={bidangKode} onChange={(e) => { setBidang(e.target.value); setAhli(""); }}>
            {bidang.map((x) => <option key={x.kode} value={x.kode}>{x.nama}{x.saran ? " (saran)" : ""}</option>)}
          </select>
        </label>
        <label><span className="mb-1 block text-sm font-medium text-slate-700">Ahli (★ favorit room)</span>
          <select className={kelas} value={ahliId} onChange={(e) => setAhli(e.target.value)} required>
            <option value="">— pilih —</option>
            {pilihanAhli.map((a) => <option key={a.id} value={a.id} disabled={!!a.catatan}>{a.label}{a.catatan ? ` — ${a.catatan}` : ""}</option>)}
          </select>
        </label>
        <label><span className="mb-1 block text-sm font-medium text-slate-700">Biaya Ahli (Rp, kosong bila tanpa biaya)</span>
          <input className={kelas} inputMode="numeric" value={biaya} onChange={(e) => setBiaya(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="sm:col-span-2"><span className="mb-1 block text-sm font-medium text-slate-700">Alasan (unsur yang perlu keahlian khusus)</span>
          <textarea rows={2} className={kelas} value={alasan} onChange={(e) => setAlasan(e.target.value)} required />
        </label>
        <label><span className="mb-1 block text-sm font-medium text-slate-700">Tindakan RTLS terkait</span>
          <select className={kelas} value={tindakanRtlsId} onChange={(e) => setTindakan(e.target.value)}>
            <option value="">Buat otomatis &ldquo;Minta keterangan Ahli&rdquo;</option>
            {tindakan.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      {biaya && Number(biaya) > 0 && <p className="text-xs text-amber-800">Permintaan berbiaya wajib disetujui Kasubdit/Direktur.</p>}

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-slate-700">Daftar pertanyaan — setiap pertanyaan wajib tertaut unsur pasal</legend>
        {b && b.templat.length > 0 && (
          <div className="flex flex-wrap gap-1 text-xs">
            <span className="text-slate-500">Templat {b.nama}:</span>
            {b.templat.map((t) => <button key={t} type="button" className="rounded bg-slate-100 px-2 py-0.5 hover:bg-slate-200" onClick={() => setQs((x) => [...x.filter((q) => q.teks.trim()), { teks: t, unsurIds: [] }])}>+ {t.slice(0, 50)}…</button>)}
          </div>
        )}
        {qs.map((q, i) => (
          <div key={i} className={`space-y-2 rounded-lg p-3 ring-1 ${q.teks.trim() && !q.unsurIds.length ? "ring-amber-400" : "ring-slate-200"}`}>
            <div className="flex gap-2">
              <span className="pt-2 text-sm text-slate-500">{i + 1}.</span>
              <textarea rows={2} className={kelas} value={q.teks} onChange={(e) => ubahQ(i, { teks: e.target.value })} placeholder="Pertanyaan untuk Ahli" />
              <button type="button" className="text-xs text-red-700 underline" onClick={() => setQs((x) => x.filter((_, j) => j !== i))}>Hapus</button>
            </div>
            <div className="space-y-1 pl-5 text-xs">
              {unsur.map((g) => (
                <div key={g.label}><span className="font-semibold text-slate-500">{g.label}: </span>
                  {g.unsur.map(([id, teks]) => (
                    <label key={id} className="mr-3 inline-flex items-center gap-1">
                      <input type="checkbox" checked={q.unsurIds.includes(id)} onChange={() => ubahQ(i, { unsurIds: q.unsurIds.includes(id) ? q.unsurIds.filter((u) => u !== id) : [...q.unsurIds, id] })} />{teks}
                    </label>
                  ))}
                </div>
              ))}
              {q.teks.trim() && !q.unsurIds.length && <p className="text-amber-800">⚠ Pertanyaan belum terkait unsur pasal.</p>}
            </div>
          </div>
        ))}
        <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" onClick={() => setQs((x) => [...x, { teks: "", unsurIds: [] }])}>+ Pertanyaan</button>
      </fieldset>
      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{hasil.pesan}</p>}
      <button disabled={proses} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{proses ? "Memproses…" : "Ajukan permintaan Ahli"}</button>
    </form>
  );
}
