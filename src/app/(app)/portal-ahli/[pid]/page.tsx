import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { LABEL_STATUS_AHLI, permintaanPortal, tenggatAktif } from "@/lib/ahli/layanan";
import { Area, Centang, FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana } from "@/components/Ui";
import { bapAksi, jawabAksi, periksaAksi, terimaAksi } from "../actions";

export default async function PortalPermintaan({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const p = await bukaHalaman(`/portal-ahli/${pid}`, ["AHLI"]);
  const x = await permintaanPortal(p, pid);
  if (!x) notFound();
  const [dokumen, bb] = await Promise.all([
    db.dokumen.findMany({ where: { id: { in: x.bahan.map((b) => b.dokumenId ?? "") } }, select: { id: true, judul: true, status: true } }),
    db.barangBukti.findMany({ where: { id: { in: x.bahan.map((b) => b.barangBuktiId ?? "") } }, select: { id: true, label: true, nama: true, ciri: true, salinanKunci: true, salinanSha256: true } }),
  ]);
  const t = tenggatAktif(x);
  const periksa = ["DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"].includes(x.status);
  const id_ = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{x.perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Permintaan keterangan Ahli</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm"><Lencana warna="biru">{LABEL_STATUS_AHLI[x.status]}</Lencana>{t?.[1] && `Tenggat ${t[0]}: ${fmtTanggal(t[1])}`}{x.jadwalPemeriksaan && ` · Jadwal pemeriksaan ${x.jadwalPemeriksaan.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB`}</p>
        <p className="mt-1 text-sm text-slate-700">Surat {x.nomorSurat}. {x.alasan}</p>
      </div>
      {x.status === "DIMINTA" && <FormAksi aksi={terimaAksi} tombol="Terima permintaan" className="max-w-xs">{id_("permintaanId", x.id)}</FormAksi>}
      {x.status === "DITERIMA_AHLI" && <FormAksi aksi={periksaAksi} tombol="Mulai pemeriksaan bahan" className="max-w-xs">{id_("permintaanId", x.id)}</FormAksi>}

      <Kartu judul="Bahan yang dikirim kepada Anda">
        <ul className="space-y-1 text-sm">
          {x.bahan.map((b) => {
            const d = dokumen.find((y) => y.id === b.dokumenId), z = bb.find((y) => y.id === b.barangBuktiId);
            const bisaUnduh = x.status !== "BAP_SELESAI" && (d ? d.status === "AKTIF" : !!z?.salinanKunci);
            return (
              <li key={b.id}>
                {d ? `Dokumen: ${d.judul}` : z ? `Barang bukti ${z.label}: ${z.nama} — ${z.ciri}` : "Bahan"}
                {z?.salinanSha256 && <span className="block break-all font-mono text-xs text-slate-500">SHA-256 {z.salinanSha256}</span>}
                {bisaUnduh ? <a className="ml-2 underline" href={`/api/portal-ahli/bahan/${b.id}`}>Unduh</a> : z && !z.salinanKunci ? <span className="ml-2 text-xs text-slate-500">(barang fisik — diserahkan langsung)</span> : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-slate-500">Integritas setiap file diperiksa ulang (hash) saat diunduh.</p>
      </Kartu>

      <Kartu judul="Pertanyaan penyidik">
        <ol className="space-y-3">
          {x.pertanyaan.map((q) => (
            <li key={q.id} className="space-y-2 rounded-lg p-3 text-sm ring-1 ring-slate-200">
              <p><b>{q.nomor}.</b> {q.teks}</p>
              <p className="text-xs text-slate-500">Terkait unsur: {q.unsur.map((u) => u.unsur.teks).join("; ")}</p>
              {periksa ? (
                <FormAksi aksi={jawabAksi} tombol="Simpan jawaban" varian="sekunder" className="space-y-2">
                  {id_("permintaanId", x.id)}{id_("pertanyaanId", q.id)}
                  <Area label="Jawaban" name="jawaban" rows={3} defaultValue={q.jawaban ?? ""} required minLength={10} />
                </FormAksi>
              ) : q.jawaban ? <p className="rounded bg-slate-50 p-2">{q.jawaban}</p> : null}
            </li>
          ))}
        </ol>
      </Kartu>

      {(x.status === "PEMERIKSAAN_BAHAN" || x.status === "PEMERIKSAAN_AHLI") && (
        <Kartu judul="Unggah BAP Ahli / laporan ahli">
          <FormAksi aksi={bapAksi} tombol="Unggah & selesaikan" className="space-y-3" konfirmasi="Unggah BAP Ahli? Setelah ini jawaban tidak dapat diubah.">
            {id_("permintaanId", x.id)}
            <Isian label="File BAP Ahli (PDF)" name="berkas" type="file" accept=".pdf" required />
            <Centang name="pernyataan" label="Saya menyatakan keterangan ini diberikan dengan sebenarnya berdasarkan keahlian saya." />
          </FormAksi>
          <p className="mt-2 text-xs text-slate-500">Tanda tangan elektronik tersertifikasi (BSrE) menyusul pada integrasi; saat ini pernyataan dicatat bersama login 2FA Anda.</p>
        </Kartu>
      )}
      {x.status === "BAP_SELESAI" && <p className="text-sm text-green-700">BAP Ahli telah diterima. Akses unduh bahan ditutup.</p>}
    </div>
  );
}

// OCR BAP Ahli berjalan setelah respons (after()) dalam batas durasi fungsi (Vercel: maks. 300 detik)
export const maxDuration = 300;
