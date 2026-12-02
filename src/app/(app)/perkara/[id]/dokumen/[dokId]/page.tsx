import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_LIHAT_PERKARA } from "@/lib/peran";
import { hakDokumen } from "@/lib/dokumen/layanan";
import { LABEL_OCR, ukuranTeks } from "@/lib/dokumen/tampil";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { isoTanggal } from "@/lib/hukum/form";
import { namaTampil } from "@/lib/perkara/tampil";
import { Centang, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { statusFormil } from "@/lib/berkas/kelengkapan";
import { Kartu, Lencana, Peringatan, Tabel } from "@/components/Ui";
import { formilAksi, hapusAksi, metadataAksi } from "../../berkas/actions";
import { FormVersi } from "./FormVersi";
import { PanelScreening } from "./PanelScreening";
import { ringkasanScreening, tampakBap } from "@/lib/otomasi/screening";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export default async function DetailDokumen({ params }: { params: Promise<{ id: string; dokId: string }> }) {
  const { id, dokId } = await params;
  const p = await bukaHalaman(`/perkara/${id}/dokumen/${dokId}`, PERAN_LIHAT_PERKARA);
  const hak = await hakDokumen(p, id);
  if (!hak.perkara || !hak.lihatIsi) notFound();
  const dok = await db.dokumen.findFirst({
    where: { id: dokId, perkaraId: id },
    include: { jenis: true, pihak: true, versi: { orderBy: { versi: "desc" } }, entriOtomatis: true, sumberEntri: { include: { entri: true } } },
  });
  if (!dok) notFound();
  const tempus = hak.perkara.tempusMulai;
  const [pengguna, jejak, jenis, pihak] = await Promise.all([
    db.pengguna.findMany({ where: { id: { in: [dok.dibuatOlehId, dok.dihapusOlehId ?? "", dok.formilOlehId ?? "", ...dok.versi.map((v) => v.diunggahOlehId)] } } }),
    db.auditLog.findMany({ where: { objekJenis: "Dokumen", objekId: dokId }, include: { pengguna: true }, orderBy: { id: "desc" }, take: 100 }),
    db.jenisDokumen.findMany({ where: { aktif: true }, orderBy: [{ bagian: "asc" }, { urutan: "asc" }] }),
    db.pihak.findMany({ where: { perkaraId: id }, orderBy: { urutan: "asc" } }),
  ]);
  const nama = (uid: string | null) => pengguna.find((u) => u.id === uid)?.nama ?? "sistem";
  const terbaru = dok.versi[0];
  const ubah = hak.ubah && dok.status === "AKTIF";
  const formil = statusFormil(dok, dok.jenis.formil);
  const screening = dok.status === "AKTIF" && (tampakBap(dok.jenis.bagian, terbaru.teksOcr ?? "") || (await db.screeningBap.count({ where: { dokumenId: dok.id } })) > 0) ? await ringkasanScreening(dok.id) : null;
  const entri = [...(dok.entriOtomatis ? [dok.entriOtomatis] : []), ...dok.sumberEntri.map((s) => s.entri)].filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i);

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <Link href={`/perkara/${id}/berkas`} className="text-sm underline">← Berkas</Link>
        <h1 className="mt-1 text-2xl font-semibold">{dok.judul}</h1>
        <p className="text-sm text-slate-600">
          {dok.jenis.nama}{dok.nomorSurat && ` · ${dok.nomorSurat}`}{dok.tanggalDokumen && ` · ${fmtTanggal(dok.tanggalDokumen)}`}
          {dok.pihak && ` · ${namaTampil(dok.pihak, tempus)}`}
        </p>
        <div className="mt-1 flex gap-1">
          {dok.status === "DIHAPUS" && <Lencana warna="merah">dihapus</Lencana>}
          {dok.sumberTanggal === "OCR" && <Lencana warna="kuning">tanggal dibaca dari OCR — mohon periksa</Lencana>}
          {dok.tteReferensi && <Lencana warna={dok.tteSha256 === terbaru.sha256 ? "hijau" : "kuning"}>{dok.tteSha256 === terbaru.sha256 ? `TTE BSrE ${dok.tteReferensi}` : "TTE untuk versi lama — tanda tangani ulang"}</Lencana>}
        </div>
      </div>
      {screening && <PanelScreening r={screening} ubah={ubah} statusOcr={terbaru.statusOcr} tempus={tempus} />}
      {dok.status === "DIHAPUS" && <Peringatan warna="merah">Dihapus oleh {nama(dok.dihapusOlehId)} pada {dok.dihapusPada && waktu(dok.dihapusPada)}. Alasan: {dok.alasanHapus}</Peringatan>}

      <Kartu judul={`Versi (${dok.versi.length})`}>
        <Tabel kepala={["Versi", "Diunggah", "File", "Ukuran", "SHA-256", "Teks", ""]}>
          {dok.versi.map((v) => (
            <tr key={v.id}>
              <td className="px-4 py-2">v{v.versi}{v.id === terbaru.id && <span className="ml-1"><Lencana warna="hijau">terbaru</Lencana></span>}</td>
              <td className="px-4 py-2 text-xs">{waktu(v.diunggahPada)}<br />{nama(v.diunggahOlehId)}{v.catatanPerubahan && <><br /><i>{v.catatanPerubahan}</i></>}</td>
              <td className="px-4 py-2 text-xs">{v.namaFile}</td>
              <td className="px-4 py-2 text-xs">{ukuranTeks(v.ukuran)}{v.jumlahHalaman && ` · ${v.jumlahHalaman} hlm`}</td>
              <td className="max-w-[12rem] break-all px-4 py-2 font-mono text-[11px]">{v.sha256}</td>
              <td className="px-4 py-2"><Lencana warna={LABEL_OCR[v.statusOcr][1]}>{LABEL_OCR[v.statusOcr][0]}</Lencana></td>
              <td className="whitespace-nowrap px-4 py-2 text-xs">
                <a className="underline" href={`/api/dokumen/${v.id}`} target="_blank" rel="noopener">Lihat</a>{" · "}
                <a className="underline" href={`/api/dokumen/${v.id}?unduh=1`}>Unduh</a>
              </td>
            </tr>
          ))}
        </Tabel>
        <p className="mt-2 text-xs text-slate-500">Isi file diperiksa ulang terhadap SHA-256 setiap kali dibuka; bila tidak cocok, akses ditolak dan dicatat.</p>
      </Kartu>

      <Kartu judul={`Teks dokumen (v${terbaru.versi})`}>
        {terbaru.statusOcr === "SELESAI" ? (
          <>
            {terbaru.catatanOcr && <p className="mb-2 text-xs text-slate-500">{terbaru.catatanOcr}</p>}
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs">{terbaru.teksOcr}</pre>
          </>
        ) : terbaru.statusOcr === "GAGAL" ? (
          <Peringatan warna="merah">OCR gagal: {terbaru.catatanOcr}</Peringatan>
        ) : terbaru.statusOcr === "TIDAK_DIDUKUNG" ? (
          <p className="text-sm text-slate-500">Jenis file ini tidak di-OCR.</p>
        ) : (
          <p className="text-sm text-slate-500">OCR sedang berjalan di latar belakang — muat ulang halaman sebentar lagi.</p>
        )}
      </Kartu>

      {dok.jenis.formil.length > 0 && dok.status === "AKTIF" && (
        <Kartu judul="Kelengkapan formil" aksi={<Lencana warna={formil.warna}>{formil.warna === "hijau" ? "lengkap" : formil.warna === "kuning" ? "perlu dicocokkan" : "belum lengkap"}</Lencana>}>
          <p className="text-sm text-slate-600">
            Wajib: {dok.jenis.formil.map((f) => ({ TTD: "tanda tangan", CAP: "cap", TANGGAL: "tanggal", NOMOR: "nomor surat" })[f]).join(", ")}.
            {formil.kurang.length > 0 && <span className="text-red-700"> Belum ada: {formil.kurang.join(", ")}.</span>}
            {formil.belumDicocokkan.length > 0 && <span className="text-amber-800"> Belum dicocokkan dengan fisik: {formil.belumDicocokkan.join(", ")}.</span>}
          </p>
          {dok.formilPada && <p className="mt-1 text-xs text-slate-500">Terakhir diperiksa {nama(dok.formilOlehId)} · {waktu(dok.formilPada)}</p>}
          {ubah && (
            <FormAksi aksi={formilAksi} tombol="Simpan pemeriksaan" varian="sekunder" className="mt-3 space-y-2">
              <input type="hidden" name="perkaraId" value={id} />
              <input type="hidden" name="dokumenId" value={dok.id} />
              {dok.jenis.formil.includes("TTD") && <Centang name="ditandatangani" label="Ditandatangani pejabat/pihak yang berwenang" defaultChecked={dok.ditandatangani} />}
              {dok.jenis.formil.includes("CAP") && <Centang name="dicap" label="Dibubuhi cap dinas" defaultChecked={dok.dicap} />}
              {formil.belumDicocokkan.length > 0 && <Centang name="cocokkanOcr" label="Tanggal/nomor hasil OCR sudah dicocokkan dengan fisik dokumen" />}
              <p className="text-xs text-slate-500">Tanggal & nomor surat diisi lewat “Ubah metadata”. Unggah versi baru mereset tanda tangan & cap.</p>
            </FormAksi>
          )}
        </Kartu>
      )}

      <Kartu judul={`Dipakai di kronologis (${entri.length})`}>
        {entri.length ? (
          <ul className="space-y-1 text-sm">
            {entri.map((e) => <li key={e.id}>{fmtTanggal(e.waktuMulai)} · {e.perbuatan} {e.asal === "OTOMATIS" && <Lencana warna="biru">otomatis</Lencana>}</li>)}
          </ul>
        ) : <p className="text-sm text-slate-500">Belum dikutip sebagai sumber kronologis.</p>}
      </Kartu>

      {ubah && (
        <>
          <Kartu judul="Unggah versi baru"><FormVersi perkaraId={id} dokumenId={dok.id} /></Kartu>
          <Kartu judul="Ubah metadata">
            <FormAksi aksi={metadataAksi} tombol="Simpan metadata" varian="sekunder" className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="perkaraId" value={id} />
              <input type="hidden" name="dokumenId" value={dok.id} />
              <Pilihan label="Jenis" name="jenisKode" defaultValue={dok.jenisKode} opsi={jenis.map((j) => [j.kode, j.nama])} />
              <Isian label="Judul" name="judul" defaultValue={dok.judul} required />
              <Isian label="Nomor surat" name="nomorSurat" defaultValue={dok.nomorSurat ?? ""} />
              <Isian label="Tanggal dokumen" name="tanggalDokumen" type="date" defaultValue={dok.tanggalDokumen ? isoTanggal(dok.tanggalDokumen) : ""} />
              <Pilihan label="Pihak" name="pihakId" defaultValue={dok.pihakId ?? ""} opsi={[["", "—"], ...pihak.map((x) => [x.id, namaTampil(x, tempus)] as [string, string])]} />
            </FormAksi>
          </Kartu>
          <Kartu judul="Hapus dokumen">
            <p className="mb-2 text-sm text-slate-600">Dokumen tidak dihapus permanen: ditandai dihapus, semua versi tetap tersimpan, dan entri kronologis yang bersumber darinya dihitung ulang.</p>
            <FormAksi aksi={hapusAksi} tombol="Tandai dihapus" varian="bahaya" className="flex flex-wrap items-end gap-2" konfirmasi="Tandai dokumen ini sebagai dihapus?">
              <input type="hidden" name="perkaraId" value={id} />
              <input type="hidden" name="dokumenId" value={dok.id} />
              <Isian label="Alasan (min. 10 karakter)" name="alasan" required minLength={10} />
            </FormAksi>
          </Kartu>
        </>
      )}

      <Kartu judul="Jejak audit">
        <ul className="max-h-80 space-y-1 overflow-auto text-xs">
          {jejak.map((a) => (
            <li key={a.id.toString()} className="flex flex-wrap gap-2">
              <span className="text-slate-500">{waktu(a.waktu)}</span>
              <span className="font-mono">{a.aksi}</span>
              <span>{a.pengguna?.nama ?? "sistem"}</span>
              {a.detail && <span className="truncate text-slate-500">{JSON.stringify(a.detail).slice(0, 140)}</span>}
            </li>
          ))}
        </ul>
      </Kartu>
    </div>
  );
}
