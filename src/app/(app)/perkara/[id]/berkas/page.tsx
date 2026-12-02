import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_LIHAT_PERKARA } from "@/lib/peran";
import { hakDokumen } from "@/lib/dokumen/layanan";
import { BAGIAN, LABEL_OCR, hashPendek } from "@/lib/dokumen/tampil";
import { jalurRoom, teksJalur } from "@/lib/akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil } from "@/lib/perkara/tampil";
import { ukuranMaksByte } from "@/lib/penyimpanan";
import { punyaHak } from "@/lib/matriks-akses";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { FormUnggah } from "./FormUnggah";
import { statusFormil } from "@/lib/berkas/kelengkapan";

export default async function HalamanBerkas({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dihapus?: string }> }) {
  const { id } = await params;
  const { dihapus } = await searchParams;
  const p = await bukaHalaman(`/perkara/${id}/berkas`, PERAN_LIHAT_PERKARA);
  const hak = await hakDokumen(p, id);
  if (!hak.perkara) notFound();
  const perkara = hak.perkara;

  const [dokumen, jenis, pihak, unit, kronologis, saranScr] = await Promise.all([
    db.dokumen.findMany({
      where: { perkaraId: id, ...(dihapus ? {} : { status: "AKTIF" }) },
      include: { jenis: true, pihak: true, versi: { orderBy: { versi: "desc" }, take: 1 } },
      orderBy: [{ tanggalDokumen: "asc" }, { dibuatPada: "asc" }],
    }),
    db.jenisDokumen.findMany({ where: { aktif: true }, orderBy: [{ bagian: "asc" }, { urutan: "asc" }] }),
    db.pihak.findMany({ where: { perkaraId: id }, orderBy: { urutan: "asc" } }),
    perkara.unitId ? db.room.findUnique({ where: { id: perkara.unitId } }) : null,
    db.entriKronologis.groupBy({ by: ["jalur", "keyakinan"], where: { perkaraId: id }, _count: true }),
    db.saranScreening.groupBy({ by: ["dokumenId"], where: { perkaraId: id, status: "SARAN", tingkat: { in: ["TINGGI", "SEDANG"] } }, _count: true }),
  ]);
  const jumlahSaran = new Map(saranScr.map((x) => [x.dokumenId, x._count]));
  const urutJenis = new Map(jenis.map((j) => [j.kode, j.urutan]));
  const perBagian = (b: string) => dokumen.filter((d) => d.jenis.bagian === b).sort((a, b2) => (urutJenis.get(a.jenisKode) ?? 0) - (urutJenis.get(b2.jenisKode) ?? 0));
  const jml = (f: (x: (typeof kronologis)[number]) => boolean) => kronologis.filter(f).reduce((n, x) => n + x._count, 0);
  const lihatKronologis = punyaHak(p.peran, "KRONOLOGIS", "L");
  const jalurUnit = unit ? teksJalur(await jalurRoom(unit)) : "antrean triase";

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
          <h1 className="text-2xl font-semibold">Berkas perkara</h1>
        </div>
        {hak.lihatIsi && (
          <Link href={dihapus ? `/perkara/${id}/berkas` : `/perkara/${id}/berkas?dihapus=1`} className="text-sm underline">
            {dihapus ? "Sembunyikan dokumen dihapus" : "Tampilkan dokumen dihapus"}
          </Link>
        )}
      </div>
      {!hak.lihatIsi && <Peringatan warna="biru">Tampilan Mindik: sampul dan daftar isi saja (sesuai matriks hak akses).</Peringatan>}

      {hak.ubah && (
        <Kartu judul="Unggah dokumen">
          <FormUnggah
            perkaraId={id}
            jenis={jenis.map((j) => ({ kode: j.kode, nama: j.nama, bagian: j.bagian, perluPihak: j.perluPihak }))}
            bagian={BAGIAN.filter(([b]) => b !== "SAMPUL" && b !== "KRONOLOGIS")}
            pihak={pihak.map((x) => [x.id, `${namaTampil(x, perkara.tempusMulai)} (${x.peran.toLowerCase()})`])}
            ukuranMaksMb={Math.round(ukuranMaksByte() / 1048576)}
          />
        </Kartu>
      )}

      {BAGIAN.map(([b, label]) => {
        if (b === "SAMPUL") {
          return (
            <Kartu key={b} judul={label}>
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
                <dt className="text-slate-500">Nomor LP</dt><dd className="font-mono">{perkara.nomorLp}</dd>
                <dt className="text-slate-500">Perkara</dt><dd>{perkara.judul}</dd>
                <dt className="text-slate-500">Unit</dt><dd>{jalurUnit}</dd>
                <dt className="text-slate-500">Tanggal LP</dt><dd>{fmtTanggal(perkara.tanggalLp)}</dd>
              </dl>
              <h3 className="mb-1 mt-4 text-sm font-medium">Daftar isi</h3>
              <ol className="space-y-1 text-sm">
                {BAGIAN.slice(1).map(([bb, ll]) => (
                  <li key={bb}>
                    <span className="text-slate-700">{ll}</span>
                    {bb === "KRONOLOGIS" ? (
                      <span className="text-slate-500"> — {jml(() => true)} entri</span>
                    ) : (
                      <ul className="ml-5 list-disc text-slate-600">
                        {perBagian(bb).map((d) => <li key={d.id}>{d.judul}{d.nomorSurat && ` · ${d.nomorSurat}`}{d.tanggalDokumen && ` · ${fmtTanggal(d.tanggalDokumen)}`}</li>)}
                        {perBagian(bb).length === 0 && <li className="list-none text-slate-400">belum ada dokumen</li>}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </Kartu>
          );
        }
        if (b === "KRONOLOGIS") {
          return (
            <Kartu key={b} judul={label}>
              <p className="text-sm">
                {jml((x) => x.jalur === "PERISTIWA")} entri peristiwa · {jml((x) => x.jalur === "PENANGANAN")} entri penanganan ·{" "}
                <span className={jml((x) => x.keyakinan === "BELUM_DIDUKUNG") ? "text-red-700" : ""}>{jml((x) => x.keyakinan === "BELUM_DIDUKUNG")} belum didukung bukti</span>
              </p>
              {lihatKronologis && (
                <p className="mt-2 flex gap-4 text-sm">
                  <Link className="underline" href={`/perkara/${id}/kronologis`}>Buka kronologis</Link>
                  <a className="underline" href={`/perkara/${id}/kronologis/ekspor?format=naratif`}>Unduh naratif</a>
                  <a className="underline" href={`/perkara/${id}/kronologis/ekspor?format=csv`}>Unduh tabel (CSV)</a>
                </p>
              )}
            </Kartu>
          );
        }
        const daftar = perBagian(b);
        return (
          <Kartu key={b} judul={label}>
            {daftar.length === 0 ? (
              <p className="text-sm text-slate-400">Belum ada dokumen.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr><th className="py-1 pr-3">Dokumen</th><th className="pr-3">Nomor</th><th className="pr-3">Tanggal</th><th className="pr-3">Versi</th><th className="pr-3">SHA-256</th><th className="pr-3">Formil</th><th>Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {daftar.map((d) => {
                      const v = d.versi[0];
                      return (
                        <tr key={d.id} className={d.status === "DIHAPUS" ? "text-slate-400 line-through" : ""}>
                          <td className="py-1.5 pr-3">
                            {hak.lihatIsi ? <Link className="underline" href={`/perkara/${id}/dokumen/${d.id}`}>{d.judul}</Link> : d.judul}
                            <span className="block text-xs text-slate-500 no-underline">{d.jenis.nama}{d.pihak && ` · ${namaTampil(d.pihak, perkara.tempusMulai)}`}</span>
                          </td>
                          <td className="pr-3 text-xs">{d.nomorSurat ?? "—"}</td>
                          <td className="whitespace-nowrap pr-3 text-xs">
                            {d.tanggalDokumen ? fmtTanggal(d.tanggalDokumen) : "—"}
                            {d.sumberTanggal === "OCR" && <span className="ml-1"><Lencana warna="kuning">dari OCR</Lencana></span>}
                          </td>
                          <td className="pr-3 text-xs">v{v?.versi}</td>
                          <td className="pr-3 font-mono text-xs" title={v?.sha256}>{v && hashPendek(v.sha256)}</td>
                          <td className="pr-3">{d.status === "AKTIF" && d.jenis.formil.length > 0 && (() => { const f = statusFormil(d, d.jenis.formil); return <Lencana warna={f.warna}>{f.warna === "hijau" ? "lengkap" : f.warna === "kuning" ? "cocokkan" : `kurang ${f.kurang.length}`}</Lencana>; })()}</td>
                          <td>
                            {d.status === "DIHAPUS" ? <Lencana warna="merah">dihapus</Lencana> : v && <Lencana warna={LABEL_OCR[v.statusOcr][1]}>{LABEL_OCR[v.statusOcr][0]}</Lencana>}
                            {d.status === "AKTIF" && hak.lihatIsi && (jumlahSaran.get(d.id) ?? 0) > 0 && (
                              <Link href={`/perkara/${id}/dokumen/${d.id}`} className="ml-1 inline-block no-underline" title="Hasil screening BAP: unsur yang tampak didukung, menunggu konfirmasi">
                                <Lencana warna="biru">{jumlahSaran.get(d.id)} saran unsur</Lencana>
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Kartu>
        );
      })}
    </div>
  );
}
