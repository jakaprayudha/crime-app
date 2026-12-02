import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_AHLI_PERKARA } from "@/lib/peran";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { hakAhli, LABEL_STATUS_AHLI, tenggatAktif } from "@/lib/ahli/layanan";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { bahanAksi, bapAksi, batalAksi, entriAksi, jadwalAksi, putuskanAksi, suratAksi } from "../actions";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export default async function DetailPermintaanAhli({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const p = await bukaHalaman(`/perkara/${id}/ahli/${pid}`, PERAN_AHLI_PERKARA);
  const h = await hakAhli(p, id);
  if (!h.perkara) notFound();
  const x = await db.permintaanAhli.findFirst({
    where: { id: pid, perkaraId: id },
    include: { ahli: true, pertanyaan: { orderBy: { nomor: "asc" }, include: { unsur: { include: { unsur: true } } } }, bahan: true, riwayat: { orderBy: { waktu: "asc" } } },
  });
  if (!x) notFound();
  const [dokumen, bb, entri, orang, bidang] = await Promise.all([
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, include: { jenis: true }, orderBy: { dibuatPada: "desc" } }),
    db.barangBukti.findMany({ where: { perkaraId: id }, include: { kategori: true } }),
    db.entriKronologis.findMany({ where: { perkaraId: id, jalur: "PERISTIWA" }, orderBy: { waktuMulai: "asc" } }),
    db.pengguna.findMany({ where: { id: { in: [x.dibuatOlehId, x.diputuskanOlehId ?? "", ...x.riwayat.map((r) => r.olehId ?? "")] } } }),
    db.bidangAhli.findUnique({ where: { kode: x.bidangKode } }),
  ]);
  const nama = (u: string | null) => orang.find((o) => o.id === u)?.nama ?? "sistem";
  const aktif = ["DISETUJUI", "DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status);
  const t = tenggatAktif(x);
  const tampilBahan = (b: (typeof x.bahan)[number]) => {
    if (b.dokumenId) { const d = dokumen.find((d) => d.id === b.dokumenId); return d ? `Dokumen: ${d.judul}` : "Dokumen (dihapus)"; }
    const z = bb.find((y) => y.id === b.barangBuktiId);
    return z ? `Barang bukti ${z.label}: ${z.nama}${b.hashDiperiksa ? ` (hash ${b.hashDiperiksa.toLowerCase().replace(/_/g, " ")})` : ""}` : "Barang bukti";
  };
  const id_ = (k: string, v: string) => <input type="hidden" name={k} value={v} />;

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <Link href={`/perkara/${id}/ahli`} className="text-sm underline">← Ahli</Link>
        <h1 className="mt-1 text-2xl font-semibold">Permintaan Ahli #{x.nomor}: {x.ahli.nama}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          {bidang?.nama} · {x.ahli.instansi}{x.biaya ? ` · biaya Rp${Number(x.biaya).toLocaleString("id-ID")}` : ""}
          <Lencana warna={x.status === "BAP_SELESAI" ? "hijau" : "biru"}>{LABEL_STATUS_AHLI[x.status]}</Lencana>
          {t?.[1] && <span>Tenggat {t[0]}: {fmtTanggal(t[1])}</span>}
        </p>
        <p className="mt-1 text-sm">{x.alasan}</p>
      </div>
      {!x.ahli.penggunaId && aktif && <Peringatan>Ahli belum memiliki akun portal — bahan dikirim manual dan BAP Ahli ditautkan penyidik.</Peringatan>}

      <Kartu judul="Alur (A-03)">
        <ol className="space-y-1 text-sm">
          {x.riwayat.map((r) => <li key={r.id}><span className="text-xs text-slate-500">{waktu(r.waktu)}</span> · <b>{LABEL_STATUS_AHLI[r.status]}</b> · {nama(r.olehId)}{r.catatan && ` — ${r.catatan}`}</li>)}
        </ol>
        {x.jadwalPemeriksaan && <p className="mt-2 text-sm">Jadwal pemeriksaan: {waktu(x.jadwalPemeriksaan)} WIB</p>}
      </Kartu>

      {x.status === "MENUNGGU_PERSETUJUAN" && h.setujui && x.dibuatOlehId !== p.id && (
        <Kartu judul={`Persetujuan atasan${x.biaya ? " (berbiaya: Kasubdit/Direktur)" : ""}`}>
          <FormAksi aksi={putuskanAksi} tombol="Simpan keputusan" varian="sekunder" className="grid max-w-xl gap-2 sm:grid-cols-[12rem_1fr]">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Pilihan label="Keputusan" name="keputusan" opsi={[["setuju", "Setujui"], ["tolak", "Tolak"]]} />
            <Isian label="Catatan (wajib bila menolak)" name="catatan" />
          </FormAksi>
        </Kartu>
      )}

      <Kartu judul={`Bahan untuk Ahli (${x.bahan.length})`}>
        <ul className="list-disc pl-5 text-sm">{x.bahan.map((b) => <li key={b.id}>{tampilBahan(b)}</li>)}{!x.bahan.length && <li className="list-none text-slate-500">Belum ada bahan.</li>}</ul>
        <p className="mt-1 text-xs text-slate-500">Ahli hanya dapat membuka bahan ini di portal. Barang fisik tetap dicatat serah terimanya di tab Barang bukti.</p>
        {h.ubah && aktif && (
          <FormAksi aksi={bahanAksi} tombol="Tambah bahan" varian="sekunder" className="mt-2 flex flex-wrap items-end gap-2">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Pilihan label="Dokumen / barang bukti" name="bahan" opsi={[["", "— pilih —"], ...dokumen.map((d) => [`dok:${d.id}`, `Dokumen: ${d.judul}`] as [string, string]), ...bb.map((y) => [`bb:${y.id}`, `BB ${y.label}: ${y.nama}`] as [string, string])]} />
          </FormAksi>
        )}
      </Kartu>

      {x.status === "DISETUJUI" && h.surat && (
        <Kartu judul="Kirim surat permintaan (langkah 5)">
          <FormAksi aksi={suratAksi} tombol="Tandai surat terkirim" className="grid max-w-2xl gap-2 sm:grid-cols-2">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Isian label="Nomor surat" name="nomorSurat" required />
            <Pilihan label="Dokumen surat (unggah di tab Berkas)" name="dokumenSuratId" opsi={[["", "— pilih —"], ...dokumen.filter((d) => d.jenisKode === "SURAT_PERMINTAAN_AHLI").map((d) => [d.id, d.judul] as [string, string])]} />
          </FormAksi>
        </Kartu>
      )}

      <Kartu judul="Pertanyaan & jawaban (A-05)">
        <ol className="space-y-3">
          {x.pertanyaan.map((q) => (
            <li key={q.id} className="rounded-lg p-3 text-sm ring-1 ring-slate-200">
              <p><b>{q.nomor}.</b> {q.teks}</p>
              <p className="mt-1 flex flex-wrap gap-1 text-xs">{q.unsur.map((u) => <span key={u.unsurId} className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-900">{u.unsur.teks}</span>)}</p>
              {q.jawaban ? <p className="mt-2 rounded bg-slate-50 p-2">{q.jawaban}</p> : <p className="mt-2 text-xs text-slate-400">Belum dijawab.</p>}
              {x.status === "BAP_SELESAI" && h.ubah && q.jawaban && (
                q.entriId ? <p className="mt-1 text-xs text-green-700">Menjadi sumber entri kronologis.</p> : (
                  <FormAksi aksi={entriAksi} tombol="Jadikan sumber" varian="sekunder" className="mt-2 flex flex-wrap items-end gap-2">
                    {id_("perkaraId", id)}{id_("pertanyaanId", q.id)}
                    <Pilihan label="Entri kronologis peristiwa" name="entriId" opsi={entri.map((e) => [e.id, `${fmtTanggal(e.waktuMulai)} — ${e.perbuatan.slice(0, 60)}`] as [string, string])} />
                  </FormAksi>
                )
              )}
            </li>
          ))}
        </ol>
        {x.bapDokumenId && <p className="mt-3 text-sm">BAP Ahli: <Link className="underline" href={`/perkara/${id}/dokumen/${x.bapDokumenId}`}>buka dokumen</Link> — unsur terkait sudah ditautkan ke matriks sebagai keterangan Ahli{x.tindakanRtlsId && "; tindakan RTLS ditutup otomatis"}.</p>}
      </Kartu>

      {h.ubah && ["DITERIMA_AHLI", "PEMERIKSAAN_BAHAN"].includes(x.status) && (
        <Kartu judul="Jadwalkan pemeriksaan Ahli (langkah 6)">
          <FormAksi aksi={jadwalAksi} tombol="Jadwalkan" varian="sekunder" className="flex flex-wrap items-end gap-2">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Isian label="Waktu pemeriksaan" name="waktu" type="datetime-local" required />
          </FormAksi>
        </Kartu>
      )}
      {h.ubah && ["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status) && (
        <Kartu judul="Tautkan BAP Ahli yang diunggah di berkas (bila Ahli tanpa portal)">
          <FormAksi aksi={bapAksi} tombol="Tautkan BAP & selesaikan" varian="sekunder" className="flex flex-wrap items-end gap-2" konfirmasi="Tandai permintaan selesai dengan BAP ini?">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Pilihan label="BAP Ahli" name="dokumenId" opsi={[["", "— pilih —"], ...dokumen.filter((d) => d.jenisKode === "BAP_AHLI").map((d) => [d.id, d.judul] as [string, string])]} />
          </FormAksi>
        </Kartu>
      )}
      {h.ubah && aktif && (
        <details className="text-sm">
          <summary className="cursor-pointer text-red-700 underline">Batalkan permintaan</summary>
          <FormAksi aksi={batalAksi} tombol="Batalkan" varian="bahaya" className="mt-2 flex flex-wrap items-end gap-2">
            {id_("perkaraId", id)}{id_("permintaanId", x.id)}
            <Isian label="Alasan" name="alasan" required minLength={10} />
          </FormAksi>
        </details>
      )}
    </div>
  );
}
