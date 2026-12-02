import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, wherePerkara } from "@/lib/akses";
import { peranDenganHak } from "@/lib/matriks-akses";
import { LABEL_ALAT_BUKTI } from "@/lib/berkas/matriks";
import { LABEL_STATUS_PERKARA, periksaKelengkapan } from "@/lib/berkas/kelengkapan";
import { hashPendek } from "@/lib/dokumen/tampil";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { FormAksi, Isian, Pilihan, Area } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { checklistAksi, kirimBerkasAksi, lepasBuktiAksi, p19Aksi, p21Aksi, tautkanBuktiAksi } from "./actions";

const TITIK = { merah: "bg-red-600", kuning: "bg-amber-500", hijau: "bg-green-600" } as const;
const LENCANA = { merah: "merah", kuning: "kuning", hijau: "hijau" } as const;
const PERAN_LIHAT = peranDenganHak("BERKAS", "L").filter((x) => x !== "MINDIK");

export default async function HalamanKelengkapan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/kelengkapan`, PERAN_LIHAT);
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } });
  if (!perkara) notFound();

  const [k, ubah, dokumen, pengiriman, anggota] = await Promise.all([
    periksaKelengkapan(id),
    bolehUbahPerkara(p, perkara),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, include: { jenis: true }, orderBy: [{ jenisKode: "asc" }, { judul: "asc" }] }),
    db.pengirimanBerkas.findMany({ where: { perkaraId: id }, orderBy: { ke: "desc" }, include: { p19: { include: { petunjuk: { orderBy: { nomor: "asc" } } } } } }),
    perkara.unitId ? db.pengguna.findMany({ where: { roomId: perkara.unitId, aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } }, orderBy: { nama: "asc" } }) : [],
  ]);
  const opsiDokumen: [string, string][] = [["", "— pilih dokumen —"], ...dokumen.map((d) => [d.id, `${d.judul} (${d.jenis.alatBukti ? LABEL_ALAT_BUKTI[d.jenis.alatBukti] : d.jenis.nama})`] as [string, string])];
  const opsiJenis: [string, string][] = [["", "otomatis dari jenis dokumen"], ...Object.entries(LABEL_ALAT_BUKTI)];
  const kelompok = [...new Set(k.butir.map((b) => b.kelompok))];
  const jml = (w: string) => k.butir.filter((b) => b.warna === w).length;
  const terbuka = pengiriman[0] && !pengiriman[0].hasil && perkara.status === "BERKAS_DIKIRIM" ? pengiriman[0] : null;
  const hariIni = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
          <h1 className="text-2xl font-semibold">Kelengkapan berkas</h1>
          <p className="text-sm text-slate-600">Status: <b>{LABEL_STATUS_PERKARA[perkara.status] ?? perkara.status}</b></p>
        </div>
        <a href={`/perkara/${id}/kelengkapan/pdf`} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">Unduh PDF berkas</a>
      </div>

      <Kartu judul="Kirim berkas ke Penuntut Umum (Tahap I)">
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <Lencana warna="merah">{jml("merah")} merah</Lencana>
          <Lencana warna="kuning">{jml("kuning")} kuning</Lencana>
          <Lencana warna="hijau">{jml("hijau")} hijau</Lencana>
          <Lencana warna={k.matriks.lengkap ? "hijau" : "merah"}>{k.matriks.terbukti}/{k.matriks.total} unsur terbukti</Lencana>
        </div>
        {k.bolehKirim ? (
          ubah ? (
            <FormAksi aksi={kirimBerkasAksi} tombol="Kirim berkas" className="max-w-xs space-y-2" konfirmasi="Kirim berkas ke Penuntut Umum? PDF berkas saat ini akan disusun dan disimpan sebagai arsip pengiriman.">
              <input type="hidden" name="perkaraId" value={id} />
            </FormAksi>
          ) : (
            <p className="text-sm text-slate-600">Berkas lengkap. Pengiriman dilakukan penyidik/Kanit unit pemilik.</p>
          )
        ) : (
          <div className="space-y-2">
            <button type="button" disabled aria-disabled="true" className="cursor-not-allowed rounded-md bg-slate-300 px-4 py-2 text-sm font-medium text-white" title="Lengkapi berkas terlebih dahulu">Kirim berkas</button>
            <ul className="list-disc pl-5 text-sm text-red-800">{k.penghalang.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
      </Kartu>

      <Kartu judul="Checklist kelengkapan">
        <div className="space-y-4">
          {kelompok.map((g) => (
            <div key={g}>
              <h3 className="mb-1 text-xs font-semibold uppercase text-slate-500">{g}</h3>
              <ul className="space-y-1.5 text-sm">
                {k.butir.filter((b) => b.kelompok === g).map((b, i) => (
                  <li key={i} className="flex flex-wrap items-start gap-2">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TITIK[b.warna]}`} aria-label={b.warna} />
                    <span className="flex-1">
                      {b.tautan ? <Link href={b.tautan} className="hover:underline">{b.teks}</Link> : b.teks}
                      {b.manual?.status && <span className="ml-2 text-xs text-slate-500">({b.manual.status === "TERPENUHI" ? "terpenuhi" : "tidak relevan"}{b.manual.catatan ? `: ${b.manual.catatan}` : ""})</span>}
                    </span>
                    {b.manual && ubah && (
                      <details className="w-full text-xs sm:w-auto">
                        <summary className="cursor-pointer text-slate-600 underline">Periksa</summary>
                        <FormAksi aksi={checklistAksi} tombol="Simpan" varian="sekunder" className="mt-2 space-y-2">
                          <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="butir" value={b.manual.butir} />
                          <Pilihan label="Status" name="status" defaultValue={b.manual.status ?? "TERPENUHI"} opsi={[["TERPENUHI", "Terpenuhi"], ["TIDAK_RELEVAN", "Tidak relevan (wajib alasan)"], ["BELUM", "Belum"]]} />
                          <Isian label="Catatan / dokumen pendukung" name="catatan" defaultValue={b.manual.catatan ?? ""} />
                        </FormAksi>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Kartu>

      <section id="matriks" className="space-y-3">
        <h2 className="text-lg font-semibold">Matriks unsur × alat bukti</h2>
        <p className="text-sm text-slate-600">Setiap unsur pasal yang diterapkan wajib didukung minimal dua alat bukti (dua dokumen berbeda). Kuning: dua alat bukti tetapi satu jenis.</p>
        {k.matriks.pasal.length === 0 && <Peringatan warna="merah">Belum ada pasal yang disangkakan.</Peringatan>}
        {k.matriks.pasal.map((ps) => (
          <Kartu key={ps.label} judul={<>{ps.label} <span className="font-normal text-slate-600">— {ps.judul}</span></>}>
            <ol className="divide-y divide-slate-100">
              {ps.unsur.map((u, i) => (
                <li key={u.id} className="grid gap-3 py-3 md:grid-cols-[1fr_1.2fr]">
                  <div className="text-sm">
                    <p><span className="text-slate-500">{i + 1}.</span> {u.teks}</p>
                    <p className="mt-1 flex flex-wrap gap-1">
                      <Lencana warna={LENCANA[u.status]}>{u.jumlah} alat bukti</Lencana>
                      {u.jenis.map((j) => <Lencana key={j}>{LABEL_ALAT_BUKTI[j]}</Lencana>)}
                    </p>
                    {u.status === "merah" && ubah && <Link className="mt-1 inline-block text-xs underline" href={`/perkara/${id}/rtls?unsur=${u.id}`}>+ Buat tindakan RTLS untuk unsur ini</Link>}
                  </div>
                  <div className="space-y-2 text-sm">
                    <ul className="space-y-1">
                      {u.bukti.map((b) => (
                        <li key={b.id} className={`flex flex-wrap items-center gap-2 ${b.dokumen.status === "DIHAPUS" ? "text-slate-400 line-through" : ""}`}>
                          <span className="text-xs text-slate-500">{LABEL_ALAT_BUKTI[b.jenis]}:</span>
                          <Link className="underline" href={`/perkara/${id}/dokumen/${b.dokumenId}`}>{b.dokumen.judul}</Link>
                          {b.halaman && <span className="text-xs">hlm. {b.halaman}</span>}
                          {b.dokumen.status === "DIHAPUS" && <span className="text-xs text-red-700 no-underline">(dokumen dihapus — tidak dihitung)</span>}
                          {ubah && (
                            <FormAksi aksi={lepasBuktiAksi} tombol="Lepas" varian="bahaya" className="">
                              <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="buktiId" value={b.id} />
                            </FormAksi>
                          )}
                        </li>
                      ))}
                      {u.bukti.length === 0 && <li className="text-slate-400">Belum ada alat bukti.</li>}
                    </ul>
                    {ubah && u.saran.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500">Saran dari kronologis:</span>
                        {u.saran.map((s) => (
                          <FormAksi key={s.id} aksi={tautkanBuktiAksi} tombol={`+ ${s.judul}`} varian="sekunder" className="">
                            <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="unsurId" value={u.id} /><input type="hidden" name="dokumenId" value={s.id} />
                          </FormAksi>
                        ))}
                      </div>
                    )}
                    {ubah && (
                      <details>
                        <summary className="cursor-pointer text-xs text-slate-600 underline">Tautkan alat bukti</summary>
                        <FormAksi aksi={tautkanBuktiAksi} tombol="Tautkan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-2">
                          <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="unsurId" value={u.id} />
                          <Pilihan label="Dokumen" name="dokumenId" opsi={opsiDokumen} required />
                          <Pilihan label="Jenis alat bukti" name="jenis" opsi={opsiJenis} />
                          <Isian label="Halaman" name="halaman" />
                          <Isian label="Keterangan" name="keterangan" />
                        </FormAksi>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Kartu>
        ))}
      </section>

      <Kartu judul="Pengiriman & tanggapan Penuntut Umum">
        {pengiriman.length === 0 ? <p className="text-sm text-slate-500">Berkas belum pernah dikirim.</p> : (
          <ul className="space-y-3 text-sm">
            {pengiriman.map((x) => (
              <li key={x.id} className="rounded-lg p-3 ring-1 ring-slate-200">
                <p className="flex flex-wrap items-center gap-2">
                  <b>Tahap I ke-{x.ke}</b> · {x.dikirimPada.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} · {x.halaman} halaman ·{" "}
                  <span className="font-mono text-xs" title={x.sha256}>{hashPendek(x.sha256)}</span>
                  <a className="underline" href={`/perkara/${id}/kelengkapan/pengiriman/${x.id}`}>PDF yang dikirim</a>
                  {x.hasil ? <Lencana warna={x.hasil === "P21" ? "hijau" : "kuning"}>{x.hasil === "P21" ? "P-21" : "P-19"} · {x.nomorHasil} · {fmtTanggal(x.tanggalHasil)}</Lencana> : <Lencana warna="biru">menunggu tanggapan</Lencana>}
                </p>
                {x.p19 && (
                  <ol className="mt-2 list-decimal pl-5 text-slate-700">
                    {x.p19.petunjuk.map((pt) => <li key={pt.id}>{pt.teks}</li>)}
                  </ol>
                )}
              </li>
            ))}
          </ul>
        )}
        {terbuka && ubah && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg p-4 ring-1 ring-amber-200">
              <h3 className="mb-2 font-medium">Catat P-19 (berkas dikembalikan)</h3>
              <FormAksi aksi={p19Aksi} tombol="Catat P-19 & buat RTLS" varian="sekunder" className="space-y-2">
                <input type="hidden" name="perkaraId" value={id} />
                <Isian label="Nomor surat P-19" name="nomorSurat" required />
                <Isian label="Tanggal surat" name="tanggal" type="date" max={hariIni} required />
                <Pilihan label="Dokumen P-19 di berkas (opsional)" name="dokumenId" opsi={[["", "—"], ...dokumen.filter((d) => d.jenisKode === "P19").map((d) => [d.id, d.judul] as [string, string])]} />
                <Area label="Petunjuk Jaksa (satu petunjuk per baris)" name="petunjuk" rows={4} required />
                <Pilihan label="Penanggung jawab" name="pjId" defaultValue={p.id} opsi={anggota.map((a) => [a.id, a.nama])} />
              </FormAksi>
            </div>
            <div className="rounded-lg p-4 ring-1 ring-green-200">
              <h3 className="mb-2 font-medium">Catat P-21 (berkas lengkap)</h3>
              <FormAksi aksi={p21Aksi} tombol="Catat P-21" varian="sekunder" className="space-y-2">
                <input type="hidden" name="perkaraId" value={id} />
                <Isian label="Nomor surat P-21" name="nomorSurat" required />
                <Isian label="Tanggal surat" name="tanggal" type="date" max={hariIni} required />
                <Pilihan label="Dokumen P-21 di berkas (opsional)" name="dokumenId" opsi={[["", "—"], ...dokumen.filter((d) => d.jenisKode === "P21").map((d) => [d.id, d.judul] as [string, string])]} />
              </FormAksi>
            </div>
          </div>
        )}
      </Kartu>
    </div>
  );
}
