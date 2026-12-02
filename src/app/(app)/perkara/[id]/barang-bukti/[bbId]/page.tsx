import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { peranDenganHak } from "@/lib/matriks-akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil } from "@/lib/perkara/tampil";
import { hakBb, LABEL_STATUS_BB, penerimaSah, STATUS_AKHIR, TUJUAN, verifikasiRantai } from "@/lib/barang-bukti/layanan";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan, Tabel } from "@/components/Ui";
import { batalAksi, fotoAksi, mutasiAksi, putuskanAksi, salinanAksi, terimaAksi, verifikasiAksi } from "../actions";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const DOK_MUTASI = ["PERMINTAAN_PEMERIKSAAN_BB", "BA_SERAH_TERIMA_BB", "HASIL_LAB", "BA_TITIP_BB", "BA_KEMBALI_BB", "BA_MUSNAH_BB", "BA_TAHAP_II"];

export default async function DetailBarangBukti({ params }: { params: Promise<{ id: string; bbId: string }> }) {
  const { id, bbId } = await params;
  const p = await bukaHalaman(`/perkara/${id}/barang-bukti/${bbId}`, peranDenganHak("BARANG_BUKTI", "L").filter((x) => x !== "AHLI"));
  const h = await hakBb(p, id);
  if (!h.perkara) notFound();
  const bb = await db.barangBukti.findFirst({ where: { id: bbId, perkaraId: id }, include: { kategori: true, pihakAsal: true, foto: true, mutasi: { orderBy: { urutan: "asc" } } } });
  if (!bb) notFound();
  const [orang, dokumen, penyidik, gudang] = await Promise.all([
    db.pengguna.findMany({ where: { id: { in: [...bb.mutasi.flatMap((m) => [m.dariId, m.keId, m.dibuatOlehId, m.disetujuiOlehId]), bb.pemegangId].filter((v): v is string => !!v) } } }),
    db.dokumen.findMany({ where: { perkaraId: id, id: { in: [bb.dokumenSitaId, bb.dokumenIzinId ?? "", ...bb.mutasi.map((m) => m.dokumenId ?? "")] } } }),
    penerimaSah(id, "PENYIDIK"),
    penerimaSah(id, "GUDANG"),
  ]);
  const dokMutasi = await db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF", jenisKode: { in: DOK_MUTASI } }, include: { jenis: true }, orderBy: { dibuatPada: "desc" } });
  const nama = (uid: string | null) => (uid ? orang.find((u) => u.id === uid)?.nama ?? "?" : null);
  const judulDok = (did: string | null) => dokumen.find((d) => d.id === did)?.judul;
  const rantai = verifikasiRantai(bb.mutasi);
  const tertunda = bb.mutasi.find((m) => m.status === "MENUNGGU_PENERIMA" || m.status === "MENUNGGU_PERSETUJUAN");
  const bolehSerahkan = h.ubah && !STATUS_AKHIR.includes(bb.status) && !tertunda && (!bb.pemegangId || bb.pemegangId === p.id);

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <Link href={`/perkara/${id}/barang-bukti`} className="text-sm underline">← Barang bukti</Link>
        <h1 className="mt-1 text-2xl font-semibold">{bb.nama}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span className="font-mono">{bb.label}</span> · {bb.kategori.nama} · {bb.jumlah}
          <Lencana warna={STATUS_AKHIR.includes(bb.status) ? "abu" : "hijau"}>{LABEL_STATUS_BB[bb.status]}</Lencana>
          <Link className="underline" href={`/perkara/${id}/barang-bukti/${bb.id}/label`}>Cetak label QR</Link>
        </p>
      </div>
      {bb.kategori.khusus && <Peringatan warna="merah"><b>Penanganan khusus — {bb.kategori.nama}.</b> {bb.kategori.panduan}{bb.kategori.batasHari && bb.status === "DISITA" && <> Tindak lanjut paling lambat <b>{fmtTanggal(new Date(bb.disitaPada.getTime() + bb.kategori.batasHari * 86_400_000))}</b>.</>}{bb.penangananKhusus && <><br />Dilakukan: {bb.penangananKhusus}</>}</Peringatan>}
      {tertunda?.status === "MENUNGGU_PENERIMA" && tertunda.keId === p.id && (
        <Kartu judul="Konfirmasi penerimaan">
          <p className="mb-2 text-sm">{nama(tertunda.dariId) ?? tertunda.dariLuar} menyerahkan barang ini kepada Anda. Pindai QR pada label, atau ketik label dari barang fisik.</p>
          <FormAksi aksi={terimaAksi} tombol="Terima barang bukti" className="flex max-w-md flex-wrap items-end gap-2">
            <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} /><input type="hidden" name="mutasiId" value={tertunda.id} />
            <Isian label="Label pada barang" name="label" required placeholder="BB-…" />
          </FormAksi>
        </Kartu>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Kartu judul="Registrasi">
          <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">Ciri</dt><dd>{bb.ciri}</dd>
            <dt className="text-slate-500">Disita</dt><dd>{waktu(bb.disitaPada)}{bb.pihakAsal && ` dari ${namaTampil(bb.pihakAsal, h.perkara.tempusMulai)}`}</dd>
            <dt className="text-slate-500">BA penyitaan</dt><dd><Link className="underline" href={`/perkara/${id}/dokumen/${bb.dokumenSitaId}`}>{judulDok(bb.dokumenSitaId)}</Link></dd>
            <dt className="text-slate-500">Izin pengadilan</dt><dd>{bb.dokumenIzinId ? <Link className="underline" href={`/perkara/${id}/dokumen/${bb.dokumenIzinId}`}>{judulDok(bb.dokumenIzinId)}</Link> : "—"}</dd>
            <dt className="text-slate-500">Pemegang</dt><dd>{nama(bb.pemegangId) ?? bb.pemegangLuar ?? "—"}</dd>
            <dt className="text-slate-500">Lokasi</dt><dd>{bb.lokasiSimpan}</dd>
          </dl>
        </Kartu>
        <Kartu judul="Foto">
          <div className="flex flex-wrap gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {bb.foto.map((f) => <a key={f.id} href={`/api/bb/foto/${f.id}`} target="_blank" rel="noopener"><img src={`/api/bb/foto/${f.id}`} alt={`Foto ${bb.label}`} className="h-24 w-24 rounded object-cover ring-1 ring-slate-200" /></a>)}
            {bb.foto.length === 0 && <p className="text-sm text-slate-500">Belum ada foto.</p>}
          </div>
          {h.ubah && (
            <FormAksi aksi={fotoAksi} tombol="Unggah foto" varian="sekunder" className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} />
              <Isian label="Foto (PNG/JPG)" name="foto" type="file" accept=".png,.jpg,.jpeg" required />
            </FormAksi>
          )}
        </Kartu>
      </div>

      {bb.kategori.elektronik && (
        <Kartu judul="Bukti elektronik (BB-03)" aksi={bb.hashHasil && <Lencana warna={bb.hashHasil === "COCOK" ? "hijau" : "merah"}>{bb.hashHasil === "COCOK" ? "hash cocok" : "HASH TIDAK COCOK"}</Lencana>}>
          <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">Hash akuisisi</dt><dd className="break-all font-mono text-xs">{bb.algoritmaHash}: {bb.hashAkuisisi}</dd>
            <dt className="text-slate-500">Salinan forensik</dt>
            <dd>{bb.salinanKunci ? <><a className="underline" href={`/api/bb/${bb.id}/salinan`}>{bb.salinanNama}</a> <span className="break-all font-mono text-xs">SHA-256 {bb.salinanSha256}</span></> : "Tidak disimpan di sistem (media forensik terpisah)"}</dd>
            <dt className="text-slate-500">Diperiksa terakhir</dt><dd>{bb.hashDiperiksaPada ? waktu(bb.hashDiperiksaPada) : "—"}</dd>
          </dl>
          <p className="mt-2 text-xs text-slate-500">Hash diperiksa ulang setiap kali salinan dibuka/diunduh dan setiap kali barang dikirim ke Labfor atau Ahli.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {bb.salinanKunci && <FormAksi aksi={verifikasiAksi} tombol="Verifikasi ulang hash" varian="sekunder" className=""><input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} /></FormAksi>}
            {!bb.salinanKunci && h.ubah && (
              <FormAksi aksi={salinanAksi} tombol="Unggah salinan forensik" varian="sekunder" className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} />
                <Isian label="File salinan (hash harus cocok)" name="salinan" type="file" required />
              </FormAksi>
            )}
          </div>
        </Kartu>
      )}

      <Kartu judul="Rantai penguasaan (BB-02)" aksi={rantai.utuh ? <Lencana warna="hijau">utuh</Lencana> : <Lencana warna="merah">bermasalah</Lencana>}>
        {!rantai.utuh && <Peringatan warna="merah">{rantai.masalah.join("; ")}</Peringatan>}
        <Tabel kepala={["#", "Waktu", "Dari → ke", "Status", "Dasar", "Konfirmasi"]}>
          {bb.mutasi.map((m) => (
            <tr key={m.id} className={m.status === "DIBATALKAN" ? "text-slate-400 line-through" : ""}>
              <td className="px-4 py-2">{m.urutan}</td>
              <td className="px-4 py-2 text-xs">{waktu(m.selesaiPada ?? m.dibuatPada)}</td>
              <td className="px-4 py-2 text-xs">{nama(m.dariId) ?? m.dariLuar ?? "—"} → {nama(m.keId) ?? m.keLuar}<span className="block text-slate-500">{m.tujuan === "SITA" ? "Penyitaan" : TUJUAN[m.tujuan]?.nama}{m.lokasi && ` · ${m.lokasi}`}{m.catatan && ` · ${m.catatan}`}</span></td>
              <td className="px-4 py-2 text-xs">{LABEL_STATUS_BB[m.statusSesudah]}</td>
              <td className="px-4 py-2 text-xs">{m.dokumenId ? <Link className="underline" href={`/perkara/${id}/dokumen/${m.dokumenId}`}>{judulDok(m.dokumenId) ?? "dokumen"}</Link> : "—"}{m.hashDiperiksa && <span className="block">hash: {m.hashDiperiksa.toLowerCase().replace(/_/g, " ")}</span>}</td>
              <td className="px-4 py-2 text-xs">
                {m.status === "SELESAI" ? <>{m.labelDipindai ? "label dipindai penerima" : m.tujuan === "SITA" ? "registrasi" : "dicatat dengan berita acara"}{m.disetujuiOlehId && <span className="block">disetujui {nama(m.disetujuiOlehId)}</span>}</>
                  : m.status === "DIBATALKAN" ? "dibatalkan" : <Lencana warna="kuning">{m.status === "MENUNGGU_PENERIMA" ? `menunggu ${nama(m.keId)}` : "menunggu persetujuan atasan"}</Lencana>}
              </td>
            </tr>
          ))}
        </Tabel>
        {tertunda && (
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {tertunda.status === "MENUNGGU_PERSETUJUAN" && h.setujui && tertunda.dibuatOlehId !== p.id && (
              <FormAksi aksi={putuskanAksi} tombol="Simpan keputusan" varian="sekunder" className="grid w-full max-w-xl gap-2 sm:grid-cols-[12rem_1fr]">
                <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} /><input type="hidden" name="mutasiId" value={tertunda.id} />
                <Pilihan label={`${TUJUAN[tertunda.tujuan].nama}?`} name="keputusan" opsi={[["setuju", "Setujui"], ["tolak", "Tolak"]]} />
                <Isian label="Catatan (wajib bila menolak)" name="catatan" />
              </FormAksi>
            )}
            {tertunda.dibuatOlehId === p.id && (
              <FormAksi aksi={batalAksi} tombol="Batalkan serah terima" varian="bahaya" className="" konfirmasi="Batalkan serah terima ini?">
                <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} /><input type="hidden" name="mutasiId" value={tertunda.id} />
              </FormAksi>
            )}
          </div>
        )}
      </Kartu>

      {bolehSerahkan && (
        <Kartu judul="Serah terima / ubah status (BB-02, BB-04)">
          <FormAksi aksi={mutasiAksi} tombol="Catat serah terima" className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="bbId" value={bb.id} />
            <Pilihan label="Tujuan" name="tujuan" opsi={Object.entries(TUJUAN).map(([k, t]) => [k, `${t.nama} → ${LABEL_STATUS_BB[t.status].toLowerCase()}${t.persetujuan ? " (persetujuan atasan)" : ""}`])} />
            <Pilihan label="Penerima internal (penyidik/gudang)" name="keId" opsi={[["", "—"], ...penyidik.map((u) => [u.id, `${u.nama} (unit)`] as [string, string]), ...gudang.map((u) => [u.id, `${u.nama} (gudang)`] as [string, string])]} />
            <Isian label="Penerima luar (instansi/nama)" name="keLuar" />
            <Isian label="Lokasi baru" name="lokasi" />
            <Pilihan label="Dokumen dasar" name="dokumenId" opsi={[["", "—"], ...dokMutasi.map((d) => [d.id, `${d.judul} (${d.jenis.nama})`] as [string, string])]} />
            <Isian label="Catatan" name="catatan" />
            {!bb.pemegangId && <Isian label="Label (bila Anda sendiri penerimanya)" name="label" placeholder="BB-…" />}
          </FormAksi>
          <p className="mt-2 text-xs text-slate-500">
            Penerima internal mengonfirmasi dengan memindai QR label. Serah terima ke pihak luar wajib berita acara/surat yang ditandatangani; pengembalian dan pemusnahan wajib persetujuan atasan.
            Barang yang sudah dikembalikan, dimusnahkan, atau diserahkan Tahap II tidak dapat dimutasi lagi.
          </p>
        </Kartu>
      )}
      {h.ubah && !bolehSerahkan && !STATUS_AKHIR.includes(bb.status) && !tertunda && <p className="text-sm text-slate-500">Hanya pemegang saat ini ({nama(bb.pemegangId)}) yang dapat menyerahkan barang ini.</p>}
    </div>
  );
}
