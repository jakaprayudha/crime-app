"use client";

import { useCallback, useEffect, useState } from "react";

type Perkara = { id: string; nomorLp: string; judul: string; pihak: { id: string; nama: string; peran: string }[]; unsur: { label: string; unsur: { id: string; teks: string }[] }[] };
type Data = { diunduhPada: string; perkara: Perkara[] };
type Draf = { kunci: string; jenis: "KRONOLOGIS" | "BAP"; perkaraId: string; dasar: string; dibuat: string; entri?: Record<string, unknown>; bap?: { jenisKode: string; judul: string; pihakId?: string; tanggalDokumen?: string }; berkas?: Blob; namaBerkas?: string; status?: string; alasan?: string };

// ── IndexedDB minimal ──
const buka = () => new Promise<IDBDatabase>((ok, gagal) => {
  const r = indexedDB.open("berkas-luring", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("draf", { keyPath: "kunci" }); r.result.createObjectStore("data"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error);
});
async function idb<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await buka();
  return new Promise((ok, gagal) => { const q = fn(db.transaction(store, mode).objectStore(store)); q.onsuccess = () => ok(q.result as T); q.onerror = () => gagal(q.error); });
}
const kunciBaru = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "");
const kelas = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm";

export function AplikasiLuring() {
  const [online, setOnline] = useState(true);
  const [data, setData] = useState<Data | null>(null);
  const [draf, setDraf] = useState<Draf[]>([]);
  const [pesan, setPesan] = useState("");
  const [perkaraId, setPerkaraId] = useState("");
  const [jenis, setJenis] = useState<"KRONOLOGIS" | "BAP">("KRONOLOGIS");
  const [f, setF] = useState({ waktuMulai: "", tempat: "", perbuatan: "", pihakIds: [] as string[], unsurIds: [] as string[], jenisKode: "BAP_SAKSI", judul: "", pihakId: "" });
  const [file, setFile] = useState<File | null>(null);
  const muatDraf = useCallback(async () => setDraf(await idb<Draf[]>("draf", "readonly", (s) => s.getAll())), []);

  useEffect(() => {
    const ubah = () => setOnline(navigator.onLine);
    ubah(); window.addEventListener("online", ubah); window.addEventListener("offline", ubah);
    (async () => {
      const simpan = await idb<Data | undefined>("data", "readonly", (s) => s.get("snapshot"));
      if (simpan) setData(simpan);
      if (navigator.onLine) {
        try { const r = await fetch("/api/luring/data"); if (r.ok) { const d = (await r.json()) as Data; setData(d); await idb("data", "readwrite", (s) => s.put(d, "snapshot")); } } catch { /* luring */ }
      }
      await muatDraf();
    })();
    return () => { window.removeEventListener("online", ubah); window.removeEventListener("offline", ubah); };
  }, [muatDraf]);

  const p = data?.perkara.find((x) => x.id === perkaraId);
  const alih = (k: "pihakIds" | "unsurIds", id: string) => setF((x) => ({ ...x, [k]: x[k].includes(id) ? x[k].filter((y) => y !== id) : [...x[k], id] }));

  async function simpanDraf(e: React.FormEvent) {
    e.preventDefault();
    if (!p || !data) return;
    const d: Draf = jenis === "KRONOLOGIS"
      ? { kunci: kunciBaru(), jenis, perkaraId: p.id, dasar: data.diunduhPada, dibuat: new Date().toISOString(), entri: { jalur: "PERISTIWA", waktuMulai: f.waktuMulai, perkiraan: false, tempat: f.tempat, perbuatan: f.perbuatan, pihakIds: f.pihakIds, unsurIds: f.unsurIds, sumber: [] } }
      : { kunci: kunciBaru(), jenis, perkaraId: p.id, dasar: data.diunduhPada, dibuat: new Date().toISOString(), bap: { jenisKode: f.jenisKode, judul: f.judul, pihakId: f.pihakId || undefined, tanggalDokumen: new Date().toISOString().slice(0, 10) }, berkas: file ?? undefined, namaBerkas: file?.name };
    if (jenis === "BAP" && !file) { setPesan("Pilih file BAP"); return; }
    await idb("draf", "readwrite", (s) => s.put(d));
    setPesan("Draf tersimpan di perangkat. Sinkronkan saat online.");
    setF((x) => ({ ...x, perbuatan: "", judul: "" })); setFile(null);
    await muatDraf();
  }

  async function sinkron(paksaKunci?: string) {
    setPesan("Menyinkronkan…");
    let n = 0;
    for (const d of await idb<Draf[]>("draf", "readonly", (s) => s.getAll())) {
      if (paksaKunci && d.kunci !== paksaKunci) continue;
      const fd = new FormData();
      fd.set("draf", JSON.stringify({ kunci: d.kunci, jenis: d.jenis, perkaraId: d.perkaraId, dasar: d.dasar, paksa: d.kunci === paksaKunci, entri: d.entri, bap: d.bap }));
      if (d.berkas) fd.set("berkas", d.berkas, d.namaBerkas ?? "bap.pdf");
      try {
        const r = await fetch("/api/luring/sinkron", { method: "POST", body: fd });
        const h = await r.json();
        if (h.status === "DITERIMA" || h.status === "SUDAH") { await idb("draf", "readwrite", (s) => s.delete(d.kunci)); n++; }
        else await idb("draf", "readwrite", (s) => s.put({ ...d, status: h.status, alasan: h.alasan }));
      } catch { setPesan("Koneksi terputus — coba lagi saat online"); break; }
    }
    await muatDraf();
    setPesan(`${n} draf tersinkron.`);
  }
  const hapus = async (k: string) => { await idb("draf", "readwrite", (s) => s.delete(k)); await muatDraf(); };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Mode luring</h1>
        <p className="text-sm text-slate-600">Status: <b className={online ? "text-green-700" : "text-amber-700"}>{online ? "online" : "luring"}</b>{data && ` · data perkara diunduh ${new Date(data.diunduhPada).toLocaleString("id-ID")}`}. Draf tersimpan di perangkat ini (terhapus setelah tersinkron).</p>
      </div>
      {!data && <p className="text-sm text-amber-800">Buka halaman ini sekali saat online untuk mengunduh daftar perkara.</p>}
      {data && (
        <form onSubmit={simpanDraf} className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-slate-200">
          <div className="grid gap-3 sm:grid-cols-2">
            <select className={kelas} value={perkaraId} onChange={(e) => setPerkaraId(e.target.value)} required><option value="">— pilih perkara —</option>{data.perkara.map((x) => <option key={x.id} value={x.id}>{x.nomorLp} · {x.judul}</option>)}</select>
            <select className={kelas} value={jenis} onChange={(e) => setJenis(e.target.value as "KRONOLOGIS" | "BAP")}><option value="KRONOLOGIS">Entri kronologis peristiwa</option><option value="BAP">BAP (file)</option></select>
          </div>
          {p && jenis === "KRONOLOGIS" && (
            <div className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2"><input type="datetime-local" className={kelas} value={f.waktuMulai} onChange={(e) => setF({ ...f, waktuMulai: e.target.value })} required /><input className={kelas} placeholder="Tempat" value={f.tempat} onChange={(e) => setF({ ...f, tempat: e.target.value })} required /></div>
              <textarea className={kelas} rows={2} placeholder="Perbuatan (kata kerja aktif)" value={f.perbuatan} onChange={(e) => setF({ ...f, perbuatan: e.target.value })} required />
              <div className="flex flex-wrap gap-3 text-sm">{p.pihak.map((x) => <label key={x.id} className="flex items-center gap-1"><input type="checkbox" checked={f.pihakIds.includes(x.id)} onChange={() => alih("pihakIds", x.id)} />{x.nama}</label>)}</div>
              <div className="text-sm">{p.unsur.map((g) => <div key={g.label}><span className="text-xs font-semibold text-slate-500">{g.label}: </span>{g.unsur.map((u) => <label key={u.id} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={f.unsurIds.includes(u.id)} onChange={() => alih("unsurIds", u.id)} />{u.teks}</label>)}</div>)}</div>
            </div>
          )}
          {p && jenis === "BAP" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <select className={kelas} value={f.jenisKode} onChange={(e) => setF({ ...f, jenisKode: e.target.value })}><option value="BAP_SAKSI">BAP saksi</option><option value="BAP_TERSANGKA">BAP tersangka</option><option value="BAP_AHLI">BAP ahli</option></select>
              <select className={kelas} value={f.pihakId} onChange={(e) => setF({ ...f, pihakId: e.target.value })}><option value="">— pihak —</option>{p.pihak.map((x) => <option key={x.id} value={x.id}>{x.nama}</option>)}</select>
              <input className={kelas} placeholder="Judul" value={f.judul} onChange={(e) => setF({ ...f, judul: e.target.value })} required />
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
          )}
          <button className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white">Simpan draf di perangkat</button>
        </form>
      )}
      <section className="space-y-2">
        <div className="flex items-center justify-between"><h2 className="font-medium">Draf ({draf.length})</h2><button onClick={() => sinkron()} disabled={!online || !draf.length} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50">Sinkronkan</button></div>
        {pesan && <p className="text-sm text-slate-700">{pesan}</p>}
        <ul className="space-y-2 text-sm">
          {draf.map((d) => (
            <li key={d.kunci} className={`rounded-md p-2 ring-1 ${d.status === "KONFLIK" ? "ring-amber-300" : d.status === "DITOLAK" ? "ring-red-300" : "ring-slate-200"}`}>
              {d.jenis === "KRONOLOGIS" ? String(d.entri?.perbuatan ?? "") : `BAP: ${d.bap?.judul}`} <span className="text-xs text-slate-500">· {data?.perkara.find((x) => x.id === d.perkaraId)?.nomorLp} · {new Date(d.dibuat).toLocaleString("id-ID")}</span>
              {d.status && <p className="text-xs">{d.status === "KONFLIK" ? "Konflik" : "Ditolak"}: {d.alasan}</p>}
              <div className="mt-1 flex gap-3 text-xs">{d.status === "KONFLIK" && online && <button className="underline" onClick={() => sinkron(d.kunci)}>Kirim tetap</button>}<button className="text-red-700 underline" onClick={() => hapus(d.kunci)}>Hapus draf</button></div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
