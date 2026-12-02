"use client";

import { useActionState, useMemo, useState } from "react";
import { uraiNotulen } from "@/lib/otomasi/teks";
import { gelarAksi } from "../../otomasi-actions";

type Props = { perkaraId: string; anggota: [string, string][]; notulen: [string, string][]; tenggatAwal: string; maks: string | null };
const kelas = "rounded-md border border-slate-300 px-2 py-1 text-sm";

/** R-06: tempel notulen gelar → pratinjau arahan → pilih, atur PJ & tenggat → buat tindakan RTLS massal. */
export function FormGelar({ perkaraId, anggota, notulen, tenggatAwal, maks }: Props) {
  const [hasil, kirim, proses] = useActionState(gelarAksi, undefined);
  const [teks, setTeks] = useState("");
  const [dokumenId, setDok] = useState("");
  const [ubahan, setUbahan] = useState<Record<number, { pilih?: boolean; pjId?: string; tenggat?: string; teks?: string }>>({});
  const butir = useMemo(() => uraiNotulen(teks), [teks]);
  const cocokPj = (n: string | null) => (n ? anggota.find(([, nama]) => nama.toLowerCase().includes(n.toLowerCase()))?.[0] : undefined);
  const hariKe = (h: number) => new Date(Date.now() + 7 * 3600_000 + h * 86_400_000).toISOString().slice(0, 10);
  const baris = butir.map((b, i) => ({
    pilih: ubahan[i]?.pilih ?? true,
    teks: ubahan[i]?.teks ?? b.teks,
    pjId: ubahan[i]?.pjId ?? cocokPj(b.pj) ?? anggota[0]?.[0] ?? "",
    tenggat: ubahan[i]?.tenggat ?? b.tanggal ?? (b.hari ? hariKe(b.hari) : tenggatAwal),
  }));
  const ubah = (i: number, v: object) => setUbahan((x) => ({ ...x, [i]: { ...x[i], ...v } }));
  const payload = JSON.stringify({ dokumenId, butir: baris.filter((b) => b.pilih).map(({ teks, pjId, tenggat }) => ({ teks, pjId, tenggat })) });

  return (
    <form action={kirim} className="space-y-4">
      <input type="hidden" name="perkaraId" value={perkaraId} />
      <input type="hidden" name="payload" value={payload} />
      <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Notulen gelar (tempel teks; arahan bernomor/berpoin, opsional {"\"PJ: nama\", \"tenggat 2026-12-20\", \"(7 hari)\""})</span>
        <textarea rows={8} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={teks} onChange={(e) => { setTeks(e.target.value); setUbahan({}); }} />
      </label>
      <label className="block text-sm">Dokumen notulen di berkas (opsional){" "}
        <select className={kelas} value={dokumenId} onChange={(e) => setDok(e.target.value)}><option value="">—</option>{notulen.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      {baris.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500"><tr><th></th><th>Arahan → tindakan</th><th>PJ</th><th>Tenggat</th></tr></thead>
          <tbody>
            {baris.map((b, i) => (
              <tr key={i} className="align-top">
                <td className="py-1 pr-2"><input type="checkbox" checked={b.pilih} onChange={(e) => ubah(i, { pilih: e.target.checked })} /></td>
                <td className="py-1 pr-2"><textarea rows={2} className={`${kelas} w-full`} value={b.teks} onChange={(e) => ubah(i, { teks: e.target.value })} /></td>
                <td className="py-1 pr-2"><select className={kelas} value={b.pjId} onChange={(e) => ubah(i, { pjId: e.target.value })}>{anggota.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                <td className="py-1"><input type="date" className={kelas} value={b.tenggat} max={maks ?? undefined} onChange={(e) => ubah(i, { tenggat: e.target.value })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {hasil?.galat && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{hasil.galat}</p>}
      {hasil?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{hasil.pesan}</p>}
      <button disabled={proses || !baris.some((b) => b.pilih)} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{proses ? "Memproses…" : `Buat ${baris.filter((b) => b.pilih).length} tindakan RTLS`}</button>
    </form>
  );
}
