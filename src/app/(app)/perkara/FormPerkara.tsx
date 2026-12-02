"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { PasalDTO } from "@/lib/perkara/pasal-dto";
import { pihakKosong, type DataAwal, type PasalIsian, type PihakIsian } from "@/lib/perkara/isian";

export type { DataAwal, PasalIsian, PihakIsian };
import { cariPasalAksi, muatUlangPasal, simpanPerkaraAksi } from "./actions";

const TANGGAL_KUHP_BARU = "2026-01-02";

const kelasInput = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900";

function Label({ teks, children, className = "" }: { teks: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{teks}</span>
      {children}
    </label>
  );
}

function Bagian({ judul, ket, children }: { judul: string; ket?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <div>
        <h2 className="font-medium">{judul}</h2>
        {ket && <p className="text-xs text-slate-500">{ket}</p>}
      </div>
      {children}
    </section>
  );
}

export function FormPerkara({ awal, perkaraId, tempusTerkunci = false }: { awal: DataAwal; perkaraId?: string; tempusTerkunci?: boolean }) {
  const [d, setD] = useState<DataAwal>(awal);
  const [hasil, kirim, menyimpan] = useActionState(simpanPerkaraAksi, undefined);
  const [q, setQ] = useState("");
  const [hasilCari, setHasilCari] = useState<PasalDTO[]>([]);
  const [mencari, mulaiCari] = useTransition();
  const tempusTerakhir = useRef(awal.tempusMulai);

  const set = <K extends keyof DataAwal>(k: K, v: DataAwal[K]) => setD((x) => ({ ...x, [k]: v }));
  const peralihan = !!d.tempusMulai && d.tempusMulai.slice(0, 10) < TANGGAL_KUHP_BARU;

  // Cari pasal (debounce)
  useEffect(() => {
    if (q.trim().length < 2) { setHasilCari([]); return; }
    const t = setTimeout(() => mulaiCari(async () => setHasilCari(await cariPasalAksi(q, d.tempusMulai || new Date().toISOString()))), 300);
    return () => clearTimeout(t);
  }, [q, d.tempusMulai]);

  // Tempus berubah → muat ulang pasal (pasangan KUHP lama bergantung pada tempus)
  async function tempusSelesaiDiubah() {
    if (!d.tempusMulai || d.tempusMulai === tempusTerakhir.current || !d.pasal.length) { tempusTerakhir.current = d.tempusMulai; return; }
    tempusTerakhir.current = d.tempusMulai;
    const dto = await muatUlangPasal(d.pasal.map((p) => p.dto.pasalId), d.tempusMulai);
    setD((x) => ({ ...x, pasal: x.pasal.map((p) => ({ ...p, dto: dto.find((n) => n.pasalId === p.dto.pasalId) ?? p.dto })) }));
  }

  const tambahPasal = (dto: PasalDTO) => {
    if (d.pasal.some((p) => p.dto.pasalId === dto.pasalId)) return;
    set("pasal", [...d.pasal, { dto, diterapkan: "", alasanPeralihan: "", juncto: "" }]);
    setQ("");
  };
  const ubahPasal = (i: number, v: Partial<PasalIsian>) => set("pasal", d.pasal.map((p, j) => (j === i ? { ...p, ...v } : p)));
  const ubahPihak = (i: number, v: Partial<PihakIsian>) => set("pihak", d.pihak.map((p, j) => (j === i ? { ...p, ...v } : p)));
  const korporasi = d.pihak.filter((p) => p.jenis === "KORPORASI" && p.nama);

  const payload = JSON.stringify({
    ...d,
    pasal: d.pasal.map((p) => ({ pasalId: p.dto.pasalId, diterapkan: p.diterapkan || undefined, alasanPeralihan: p.alasanPeralihan, juncto: p.juncto })),
    pihak: d.pihak.map(({ jenisKelamin, ...p }) => ({ ...p, jenisKelamin: jenisKelamin || undefined })),
  });

  if (hasil && "ok" in hasil) {
    const warna = hasil.status === "TRIASE" ? "bg-amber-50 ring-amber-200" : "bg-green-50 ring-green-200";
    return (
      <div className={`space-y-3 rounded-xl p-5 ring-1 ${warna}`}>
        <h2 className="text-lg font-semibold">
          {hasil.status === "DITEMPATKAN" && `Perkara ditempatkan otomatis di ${hasil.jalur}`}
          {hasil.status === "TRIASE" && "Perkara masuk antrean triase"}
          {hasil.status === "USULAN_PELIMPAHAN" && `Data tersimpan — sistem mengusulkan pelimpahan ke ${hasil.jalur}`}
          {hasil.status === "TETAP" && "Data tersimpan — room perkara tetap"}
        </h2>
        <p className="text-sm">Alasan: {hasil.alasan}</p>
        {hasil.status === "TRIASE" && <p className="text-sm">Kasubdit/Direktur room kandidat akan memilih dari usulan sistem. Anda tetap dapat melengkapi data selama triase.</p>}
        {hasil.status === "USULAN_PELIMPAHAN" && <p className="text-sm">Pelimpahan berlaku setelah dikonfirmasi atasan.</p>}
        <div className="flex gap-3 text-sm">
          {hasil.bolehBuka ? <Link className="underline" href={`/perkara/${hasil.perkaraId}`}>Buka perkara</Link> : <span className="text-slate-600">Perkara berada di luar cakupan room Anda.</span>}
          <Link className="underline" href="/perkara">Daftar perkara</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={kirim} className="space-y-5">
      <input type="hidden" name="payload" value={payload} />
      {perkaraId && <input type="hidden" name="perkaraId" value={perkaraId} />}
      <p className="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
        Room tidak dipilih di sini. Setelah disimpan, sistem menganalisis pasal, uraian, pihak, bukti, dan kerugian untuk menempatkan perkara ke
        room yang sesuai, lalu menampilkan alasannya.
      </p>

      <Bagian judul="Laporan polisi">
        <div className="grid gap-3 sm:grid-cols-3">
          <Label teks="Nomor LP" className="sm:col-span-2"><input className={kelasInput} value={d.nomorLp} onChange={(e) => set("nomorLp", e.target.value)} required /></Label>
          <Label teks="Tanggal LP"><input type="date" className={kelasInput} value={d.tanggalLp} onChange={(e) => set("tanggalLp", e.target.value)} required /></Label>
          <Label teks="Judul perkara" className="sm:col-span-3"><input className={kelasInput} value={d.judul} onChange={(e) => set("judul", e.target.value)} required /></Label>
          <Label teks="Uraian singkat kejadian (min. 30 karakter)" className="sm:col-span-3">
            <textarea rows={4} className={kelasInput} value={d.uraian} onChange={(e) => set("uraian", e.target.value)} required />
          </Label>
        </div>
      </Bagian>

      <Bagian judul="Tempus & locus delicti" ket="Tempus delicti menentukan rezim KUHP: sebelum 2 Januari 2026 → aturan peralihan.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Label teks="Waktu kejadian (mulai)">
            <input type="datetime-local" className={kelasInput} value={d.tempusMulai} onChange={(e) => set("tempusMulai", e.target.value)} onBlur={tempusSelesaiDiubah} required readOnly={tempusTerkunci} />
          </Label>
          <Label teks="Sampai (bila rentang)"><input type="datetime-local" className={kelasInput} value={d.tempusSelesai} onChange={(e) => set("tempusSelesai", e.target.value)} readOnly={tempusTerkunci} /></Label>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={d.tempusPerkiraan} onChange={(e) => set("tempusPerkiraan", e.target.checked)} /> Waktu perkiraan</label>
          <Label teks="Alamat" className="sm:col-span-3"><input className={kelasInput} value={d.locusAlamat} onChange={(e) => set("locusAlamat", e.target.value)} required /></Label>
          <Label teks="Kota/kabupaten"><input className={kelasInput} value={d.locusKota} onChange={(e) => set("locusKota", e.target.value)} required /></Label>
          <Label teks="Provinsi"><input className={kelasInput} value={d.locusProvinsi} onChange={(e) => set("locusProvinsi", e.target.value)} required /></Label>
        </div>
        {tempusTerkunci && <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">Tempus delicti diturunkan otomatis dari kronologis (entri peristiwa yang tertaut unsur). Ubah melalui tab Kronologis.</p>}
        {d.tempusMulai && (
          <p className={`rounded-md px-3 py-2 text-sm ${peralihan ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700"}`}>
            Rezim: <b>{peralihan ? "PERALIHAN" : "KUHP baru"}</b>
            {peralihan && " — pasal KUHP lama dan baru akan ditampilkan berdampingan; pilih yang diterapkan dan catat alasannya (asas paling menguntungkan, Pasal 3 KUHP baru)."}
          </p>
        )}
      </Bagian>

      <Bagian judul="Pasal yang disangkakan" ket="Cari pasal KUHP baru atau UU khusus. Unsur dan ancaman tampil otomatis.">
        <div className="relative">
          <input className={kelasInput} placeholder="Ketik nomor pasal, nama tindak pidana, atau UU (mis. 492, penipuan, ITE)…" value={q} onChange={(e) => setQ(e.target.value)} disabled={!d.tempusMulai} />
          {!d.tempusMulai && <p className="mt-1 text-xs text-slate-500">Isi tempus delicti dulu agar versi pasal yang tepat dapat ditentukan.</p>}
          {(hasilCari.length > 0 || mencari) && (
            <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md bg-white text-sm shadow-lg ring-1 ring-slate-200">
              {mencari && <li className="px-3 py-2 text-slate-500">Mencari…</li>}
              {hasilCari.map((p) => (
                <li key={p.pasalId}>
                  <button type="button" onClick={() => tambahPasal(p)} className="w-full px-3 py-2 text-left hover:bg-slate-50">
                    <b>Pasal {p.nomor} {p.uu}</b> — {p.judul}
                    <span className="block text-xs text-slate-500">{p.ancaman}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          {d.pasal.map((p, i) => (
            <div key={p.dto.pasalId} className="rounded-lg p-4 ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">Pasal {p.dto.nomor} {p.dto.uu} — {p.dto.judul}</p>
                  <p className="text-xs text-slate-500">Versi {p.dto.versi}</p>
                </div>
                <button type="button" onClick={() => set("pasal", d.pasal.filter((_, j) => j !== i))} className="text-xs text-red-700 underline">Hapus</button>
              </div>
              {p.dto.peringatan && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">{p.dto.peringatan}</p>}
              {p.dto.peralihan ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {[{ v: p.dto.peralihan.lama, kode: "LAMA" as const, label: "KUHP lama" }, { v: p.dto, kode: "BARU" as const, label: "KUHP baru" }].map(({ v, kode, label }) => (
                    <div key={kode} className={`rounded-md p-3 text-sm ring-1 ${p.diterapkan === kode ? "bg-slate-50 ring-slate-900" : "ring-slate-200"}`}>
                      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
                      {v ? (
                        <>
                          <p className="font-medium">Pasal {v.nomor} — {v.judul}</p>
                          <p className="text-xs">{v.ancaman}</p>
                          {p.dto.peralihan?.lebihRingan === kode && <p className="mt-1 text-xs text-green-700">Ancaman maksimum lebih ringan (saran)</p>}
                          <ol className="mt-1 list-decimal pl-5 text-xs text-slate-600">{v.unsur.map((u) => <li key={u}>{u}</li>)}</ol>
                          {(p.dto.peralihan?.lama || kode === "BARU") && (
                            <label className="mt-2 flex items-center gap-2 text-sm">
                              <input type="radio" name={`terap-${p.dto.pasalId}`} checked={p.diterapkan === kode} onChange={() => ubahPasal(i, { diterapkan: kode })} /> Terapkan
                            </label>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-slate-600">Tidak ada padanan di KUHP lama.</p>
                      )}
                    </div>
                  ))}
                  <Label teks="Alasan pemilihan (asas paling menguntungkan, min. 20 karakter)" className="sm:col-span-2">
                    <textarea rows={2} className={kelasInput} value={p.alasanPeralihan} onChange={(e) => ubahPasal(i, { alasanPeralihan: e.target.value })} />
                  </Label>
                </div>
              ) : (
                <div className="mt-2 text-sm">
                  <p className="text-xs">{p.dto.ancaman}</p>
                  {p.dto.alternatif.length > 0 && <p className="text-xs text-slate-500">Kemungkinan: {p.dto.alternatif.join(", ")} (saran)</p>}
                  <ol className="mt-1 list-decimal pl-5 text-xs text-slate-600">{p.dto.unsur.map((u) => <li key={u}>{u}</li>)}</ol>
                </div>
              )}
              <Label teks="Juncto (opsional, mis. jo. Pasal 20 huruf c)" className="mt-2">
                <input className={kelasInput} value={p.juncto} onChange={(e) => ubahPasal(i, { juncto: e.target.value })} />
              </Label>
            </div>
          ))}
        </div>
      </Bagian>

      <Bagian judul="Pihak" ket="NIK disimpan terenkripsi. Tanggal lahir & jenis kelamin terisi dari NIK bila dikosongkan. Identitas anak dan korban kekerasan seksual disamarkan di semua tampilan.">
        <div className="space-y-3">
          {d.pihak.map((p, i) => (
            <div key={p.kunci} className="grid gap-3 rounded-lg p-4 ring-1 ring-slate-200 sm:grid-cols-4">
              <Label teks="Peran">
                <select className={kelasInput} value={p.peran} onChange={(e) => ubahPihak(i, { peran: e.target.value as PihakIsian["peran"] })}>
                  <option value="PELAPOR">Pelapor</option><option value="KORBAN">Korban</option><option value="TERSANGKA">Tersangka</option><option value="SAKSI">Saksi</option>
                </select>
              </Label>
              <Label teks="Subjek">
                <select className={kelasInput} value={p.jenis} onChange={(e) => ubahPihak(i, { jenis: e.target.value as PihakIsian["jenis"], nik: "", pengurusDariKunci: "" })}>
                  <option value="ORANG">Orang</option><option value="KORPORASI">Korporasi</option>
                </select>
              </Label>
              <Label teks={p.jenis === "KORPORASI" ? "Nama korporasi" : "Nama lengkap"} className="sm:col-span-2">
                <input className={kelasInput} value={p.nama} onChange={(e) => ubahPihak(i, { nama: e.target.value })} required />
              </Label>
              {p.jenis === "ORANG" ? (
                <>
                  <Label teks="NIK"><input className={kelasInput} inputMode="numeric" maxLength={16} value={p.nik} onChange={(e) => ubahPihak(i, { nik: e.target.value.replace(/\D/g, "") })} /></Label>
                  <Label teks="Tanggal lahir"><input type="date" className={kelasInput} value={p.tanggalLahir} onChange={(e) => ubahPihak(i, { tanggalLahir: e.target.value })} /></Label>
                  <Label teks="Jenis kelamin">
                    <select className={kelasInput} value={p.jenisKelamin} onChange={(e) => ubahPihak(i, { jenisKelamin: e.target.value as PihakIsian["jenisKelamin"] })}>
                      <option value="">—</option><option value="L">Laki-laki</option><option value="P">Perempuan</option>
                    </select>
                  </Label>
                  <Label teks="Pekerjaan"><input className={kelasInput} value={p.pekerjaan} onChange={(e) => ubahPihak(i, { pekerjaan: e.target.value })} /></Label>
                  <div className="flex flex-wrap gap-4 text-sm sm:col-span-4">
                    {p.peran === "TERSANGKA" && <label className="flex items-center gap-2"><input type="checkbox" checked={p.penyelenggaraNegara} onChange={(e) => ubahPihak(i, { penyelenggaraNegara: e.target.checked })} /> Penyelenggara negara / pegawai negeri</label>}
                    {p.peran === "KORBAN" && <label className="flex items-center gap-2"><input type="checkbox" checked={p.korbanKekerasanSeksual} onChange={(e) => ubahPihak(i, { korbanKekerasanSeksual: e.target.checked })} /> Korban kekerasan seksual</label>}
                    <label className="flex items-center gap-2"><input type="checkbox" checked={p.disabilitas} onChange={(e) => ubahPihak(i, { disabilitas: e.target.checked })} /> Penyandang disabilitas</label>
                    {korporasi.length > 0 && (
                      <label className="flex items-center gap-2">
                        Pengurus/pengendali dari
                        <select className="rounded border border-slate-300 px-2 py-1" value={p.pengurusDariKunci} onChange={(e) => ubahPihak(i, { pengurusDariKunci: e.target.value })}>
                          <option value="">—</option>
                          {korporasi.map((k) => <option key={k.kunci} value={k.kunci}>{k.nama}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <Label teks="Nomor Induk Berusaha"><input className={kelasInput} value={p.nomorIndukBerusaha} onChange={(e) => ubahPihak(i, { nomorIndukBerusaha: e.target.value })} /></Label>
                  <Label teks="Bentuk badan (PT, CV, yayasan…)"><input className={kelasInput} value={p.bentukBadan} onChange={(e) => ubahPihak(i, { bentukBadan: e.target.value })} /></Label>
                </>
              )}
              <Label teks="Alamat" className="sm:col-span-3"><input className={kelasInput} value={p.alamat} onChange={(e) => ubahPihak(i, { alamat: e.target.value })} /></Label>
              <div className="flex items-end justify-end">
                <button type="button" className="text-xs text-red-700 underline" onClick={() => set("pihak", d.pihak.filter((_, j) => j !== i).map((x) => (x.pengurusDariKunci === p.kunci ? { ...x, pengurusDariKunci: "" } : x)))}>Hapus pihak</button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5" onClick={() => set("pihak", [...d.pihak, pihakKosong("KORBAN")])}>+ Orang</button>
          <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5" onClick={() => set("pihak", [...d.pihak, pihakKosong("TERSANGKA", "KORPORASI")])}>+ Korporasi</button>
        </div>
      </Bagian>

      <Bagian judul="Bukti & kerugian" ket="Dipakai untuk analisis penempatan room.">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.buktiElektronikUtama} onChange={(e) => set("buktiElektronikUtama", e.target.checked)} /> Bukti elektronik sebagai sarana utama</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.indikasiAliranDana} onChange={(e) => set("indikasiAliranDana", e.target.checked)} /> Indikasi aliran dana / pencucian uang</label>
          <Label teks="Nilai kerugian (Rp)"><input className={kelasInput} inputMode="numeric" value={d.nilaiKerugian} onChange={(e) => set("nilaiKerugian", e.target.value.replace(/\D/g, ""))} /></Label>
        </div>
      </Bagian>

      {hasil && "galat" in hasil && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{hasil.galat}</p>}
      <button disabled={menyimpan} className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60">
        {menyimpan ? "Menyimpan & menganalisis…" : perkaraId ? "Simpan perubahan" : "Simpan & tempatkan otomatis"}
      </button>
    </form>
  );
}
