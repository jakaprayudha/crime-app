import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, wherePerkara } from "@/lib/akses";
import { peranDenganHak } from "@/lib/matriks-akses";
import { daftarEntri, teksWaktu, unsurPerkara, type FilterKronologis } from "@/lib/kronologis/layanan";
import { entriKosong, type IsianEntri } from "@/lib/kronologis/isian";
import { namaTampil } from "@/lib/perkara/tampil";
import { FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { FormEntri } from "./FormEntri";
import { hapusEntriAksi, tandaiAksi } from "./actions";
import { periksaKontradiksiAksi, putuskanKontradiksiAksi } from "../otomasi-actions";
import { Pilihan } from "@/components/FormAksi";

const KEYAKINAN = {
  BELUM_DIDUKUNG: ["merah", "belum didukung bukti"],
  SATU_SUMBER: ["kuning", "1 sumber"],
  DIKONFIRMASI: ["hijau", "dikonfirmasi ≥ 2 sumber"],
  BERTENTANGAN: ["merah", "bertentangan"],
} as const;
const isoLokal = (d: Date | null) => (d ? d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T") : "");

export default async function HalamanKronologis({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<FilterKronologis & { ubah?: string }> }) {
  const { id } = await params;
  const f = await searchParams;
  const p = await bukaHalaman(`/perkara/${id}/kronologis`, peranDenganHak("KRONOLOGIS", "L").filter((x) => x !== "AHLI"));
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } });
  if (!perkara) notFound();
  const tempus = perkara.tempusMulai;

  const [entri, semuaPihak, grupUnsur, dokumen, ubah] = await Promise.all([
    daftarEntri(id, f),
    db.pihak.findMany({ where: { perkaraId: id }, orderBy: { urutan: "asc" } }),
    unsurPerkara(id),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, orderBy: [{ jenisKode: "asc" }, { judul: "asc" }] }),
    bolehUbahPerkara(p, perkara),
  ]);
  const unsurSah = new Set(grupUnsur.flatMap((g) => g.unsur.map((u) => u.id)));
  const pihakOpsi = semuaPihak.map((x) => [x.id, `${namaTampil(x, tempus)} (${x.peran.toLowerCase()})`] as [string, string]);
  const unsurOpsi = grupUnsur.map((g) => ({ label: g.label, unsur: g.unsur.map((u) => [u.id, u.teks] as [string, string]) }));
  const dokumenOpsi = dokumen.map((d) => [d.id, d.judul] as [string, string]);

  const diubah = f.ubah ? await db.entriKronologis.findFirst({ where: { id: f.ubah, perkaraId: id, asal: "MANUAL" }, include: { pihak: true, unsur: true, sumber: true } }) : null;
  const awalUbah: IsianEntri | null = diubah && {
    jalur: diubah.jalur, waktuMulai: isoLokal(diubah.waktuMulai), waktuSelesai: isoLokal(diubah.waktuSelesai), perkiraan: diubah.perkiraan, tempat: diubah.tempat ?? "",
    lintang: diubah.lintang?.toString() ?? "", bujur: diubah.bujur?.toString() ?? "", perbuatan: diubah.perbuatan,
    pihakIds: diubah.pihak.map((x) => x.pihakId), unsurIds: diubah.unsur.map((x) => x.unsurId),
    sumber: diubah.sumber.map((s) => ({ dokumenId: s.dokumenId, halaman: s.halaman ?? "", kutipan: s.kutipan ?? "" })),
  };
  const tautanFilter = (k: keyof FilterKronologis, v: string) => `/perkara/${id}/kronologis?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([kk, vv]) => vv && kk !== "ubah")), [k]: v })}`;

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
          <h1 className="text-2xl font-semibold">Kronologis perkara</h1>
          <p className="text-sm text-slate-600">
            Tempus delicti: {teksWaktu(perkara.tempusMulai, false)}
            {perkara.tempusDariKronologis ? " — diturunkan dari kronologis" : " — dari data LP (belum ada entri peristiwa yang tertaut unsur)"} · rezim{" "}
            <b>{perkara.rezimKuhp === "PERALIHAN" ? "peralihan" : "KUHP baru"}</b>
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <a className="underline" href={`/perkara/${id}/kronologis/ekspor?format=naratif`}>Unduh naratif</a>
          <a className="underline" href={`/perkara/${id}/kronologis/ekspor?format=csv`}>Unduh tabel (CSV)</a>
        </div>
      </div>
      {perkara.pasalPerluDitinjau && (
        <Peringatan warna="merah">
          {perkara.catatanTinjau}{" "}
          {ubah && <Link className="font-medium underline" href={`/perkara/${id}/ubah`}>Tinjau pasal</Link>}
        </Peringatan>
      )}

      <KontradiksiPanel id={id} ubah={ubah} />

      {ubah && (
        <Kartu judul={awalUbah ? "Ubah entri" : "Tambah entri"}>
          <FormEntri key={f.ubah ?? "baru"} perkaraId={id} entriId={awalUbah ? f.ubah : undefined} awal={awalUbah ?? entriKosong} pihak={pihakOpsi} unsur={unsurOpsi} dokumen={dokumenOpsi} />
        </Kartu>
      )}

      <form className="flex flex-wrap items-end gap-2 text-sm">
        <select name="jalur" defaultValue={f.jalur ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua jalur</option><option value="PERISTIWA">Peristiwa</option><option value="PENANGANAN">Penanganan</option>
        </select>
        <select name="pihakId" defaultValue={f.pihakId ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua pihak</option>
          {pihakOpsi.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select name="unsurId" defaultValue={f.unsurId ?? ""} className="max-w-xs rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua unsur</option>
          {unsurOpsi.map((g) => <optgroup key={g.label} label={g.label}>{g.unsur.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>)}
        </select>
        <select name="keyakinan" defaultValue={f.keyakinan ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua tingkat keyakinan</option>
          {Object.entries(KEYAKINAN).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Saring</button>
        <Link href={`/perkara/${id}/kronologis`} className="underline">Atur ulang</Link>
      </form>

      <section aria-label="Timeline kronologis">
        <div className="hidden grid-cols-[11rem_1fr_1fr] gap-4 border-b border-slate-200 pb-2 text-xs font-semibold uppercase text-slate-500 md:grid">
          <span>Waktu</span><span>Peristiwa — apa yang terjadi</span><span>Penanganan — tindakan penyidik</span>
        </div>
        {entri.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Belum ada entri{Object.values(f).some(Boolean) ? " yang cocok dengan saringan" : ""}.</p>}
        <ol className="divide-y divide-slate-100">
          {entri.map((e) => {
            const [warna, ket] = KEYAKINAN[e.keyakinan];
            const unsurLuar = e.unsur.filter((u) => !unsurSah.has(u.unsurId));
            const kartu = (
              <div className={`space-y-1.5 rounded-lg p-3 text-sm ring-1 ${e.jalur === "PERISTIWA" ? "bg-white ring-slate-200" : "bg-slate-50 ring-slate-200"}`}>
                <div className="flex flex-wrap gap-1">
                  <Lencana warna={warna}>{ket}</Lencana>
                  {e.asal === "OTOMATIS" && <Lencana warna="biru">otomatis dari dokumen</Lencana>}
                  {e.perkiraan && <Lencana>waktu perkiraan</Lencana>}
                </div>
                <p>{e.perbuatan}</p>
                {e.tempat && <p className="text-xs text-slate-600">📍 {e.tempat}{e.lintang != null && ` (${e.lintang}, ${e.bujur})`}</p>}
                {e.pihak.length > 0 && (
                  <p className="flex flex-wrap gap-1 text-xs">{e.pihak.map((x) => <Link key={x.pihakId} href={tautanFilter("pihakId", x.pihakId)} className="rounded bg-slate-100 px-1.5 py-0.5 hover:bg-slate-200">{namaTampil(x.pihak, tempus)}</Link>)}</p>
                )}
                {e.unsur.length > 0 && (
                  <p className="flex flex-wrap gap-1 text-xs">
                    {e.unsur.map((u) => <Link key={u.unsurId} href={tautanFilter("unsurId", u.unsurId)} className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-900 hover:bg-blue-100">{u.unsur.teks}</Link>)}
                  </p>
                )}
                {unsurLuar.length > 0 && <p className="text-xs text-amber-800">⚠ {unsurLuar.length} unsur tidak lagi termasuk pasal yang disangkakan</p>}
                {e.sumber.length > 0 && (
                  <ul className="text-xs text-slate-600">
                    {e.sumber.map((s) => (
                      <li key={s.id}>
                        Sumber: <Link className="underline" href={`/perkara/${id}/dokumen/${s.dokumenId}`}>{s.dokumen.judul}</Link>
                        {s.halaman && ` hlm. ${s.halaman}`}{s.kutipan && <> — <i>“{s.kutipan}”</i></>}
                        {s.dokumen.status === "DIHAPUS" && <span className="text-red-700"> (dokumen dihapus)</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {e.keyakinan === "BERTENTANGAN" && <p className="text-xs text-red-800">Pertentangan: {e.catatanBertentangan}</p>}
                {ubah && e.asal === "MANUAL" && (
                  <div className="flex flex-wrap items-start gap-2 pt-1">
                    <Link href={`/perkara/${id}/kronologis?ubah=${e.id}`} className="rounded-md border border-slate-300 px-2 py-1 text-xs">Ubah</Link>
                    <FormAksi aksi={hapusEntriAksi} tombol="Hapus" varian="bahaya" className="" konfirmasi="Hapus entri ini?">
                      <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="entriId" value={e.id} />
                    </FormAksi>
                    {e.ditandaiBertentangan ? (
                      <FormAksi aksi={tandaiAksi} tombol="Cabut tanda bertentangan" varian="sekunder" className="">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="entriId" value={e.id} /><input type="hidden" name="ditandai" value="false" />
                      </FormAksi>
                    ) : (
                      <details className="text-xs">
                        <summary className="cursor-pointer rounded-md border border-slate-300 px-2 py-1">Tandai bertentangan</summary>
                        <FormAksi aksi={tandaiAksi} tombol="Simpan" varian="sekunder" className="mt-2 space-y-2">
                          <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="entriId" value={e.id} /><input type="hidden" name="ditandai" value="true" />
                          <Isian label="Apa yang bertentangan?" name="catatan" required minLength={10} />
                        </FormAksi>
                      </details>
                    )}
                  </div>
                )}
              </div>
            );
            return (
              <li key={e.id} className="grid gap-2 py-3 md:grid-cols-[11rem_1fr_1fr] md:gap-4">
                <div className="text-xs text-slate-600">
                  <p className="font-medium text-slate-900">{e.waktuMulai.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" })}</p>
                  <p>{e.waktuMulai.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} WIB{e.waktuSelesai && ` – ${e.waktuSelesai.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" })}`}</p>
                  <p className="md:hidden"><Lencana>{e.jalur === "PERISTIWA" ? "peristiwa" : "penanganan"}</Lencana></p>
                </div>
                {e.jalur === "PERISTIWA" ? <>{kartu}<div className="hidden md:block" /></> : <><div className="hidden md:block" />{kartu}</>}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

/** K-02: kontradiksi terdeteksi sistem (berlabel saran) dan keputusan penyidik. */
async function KontradiksiPanel({ id, ubah }: { id: string; ubah: boolean }) {
  const daftar = await db.kontradiksi.findMany({ where: { perkaraId: id }, orderBy: [{ status: "asc" }, { dibuatPada: "desc" }] });
  const entri = await db.entriKronologis.findMany({ where: { id: { in: daftar.flatMap((k) => [k.entriAId, k.entriBId]) } }, select: { id: true, perbuatan: true } });
  const teks = (eid: string) => entri.find((e) => e.id === eid)?.perbuatan.slice(0, 80) ?? "(entri dihapus)";
  const terbuka = daftar.filter((k) => k.status === "TERBUKA");
  if (!daftar.length && !ubah) return null;
  return (
    <Kartu judul={<>Kontradiksi terdeteksi ({terbuka.length} terbuka) <Lencana warna="kuning">saran</Lencana></>} aksi={ubah && <FormAksi aksi={periksaKontradiksiAksi} tombol="Periksa ulang" varian="sekunder" className=""><input type="hidden" name="perkaraId" value={id} /></FormAksi>}>
      {daftar.length === 0 ? <p className="text-sm text-slate-500">Tidak ada kontradiksi waktu/tempat antar-sumber.</p> : (
        <ul className="space-y-2 text-sm">
          {daftar.map((k) => (
            <li key={k.id} className={`rounded-md p-2 ring-1 ${k.status === "TERBUKA" ? "ring-red-200" : "text-slate-500 ring-slate-200"}`}>
              <p><Lencana warna={k.status === "TERBUKA" ? "merah" : "abu"}>{k.jenis === "WAKTU" ? "waktu" : "tempat"}</Lencana> {k.detail}</p>
              <p className="text-xs">“{teks(k.entriAId)}” ↔ “{teks(k.entriBId)}”</p>
              {k.tindakanRtlsId && <p className="text-xs">Tindakan RTLS klarifikasi diajukan.</p>}
              {k.status !== "TERBUKA" && <p className="text-xs">{k.status === "BUKAN_KONTRADIKSI" ? "Bukan kontradiksi" : "Diselesaikan"}: {k.catatan}</p>}
              {k.status === "TERBUKA" && ubah && (
                <FormAksi aksi={putuskanKontradiksiAksi} tombol="Simpan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-[14rem_1fr]">
                  <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="kontradiksiId" value={k.id} />
                  <Pilihan label="Keputusan" name="status" opsi={[["DISELESAIKAN", "Sudah diklarifikasi"], ["BUKAN_KONTRADIKSI", "Bukan kontradiksi"]]} />
                  <Isian label="Catatan" name="catatan" required minLength={10} />
                </FormAksi>
              )}
            </li>
          ))}
        </ul>
      )}
    </Kartu>
  );
}
