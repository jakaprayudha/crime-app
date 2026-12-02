import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_ATURAN_PENEMPATAN } from "@/lib/peran";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { hariIniWib, isoTanggal } from "@/lib/hukum/form";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana } from "@/components/Ui";
import { hapusDrafAturan, simpanParamAturan, tambahAturan, terbitkanAturan } from "../../actions";
import { LABEL_SINYAL, TampilanSet } from "../TampilanSet";
import { FormSimulasi } from "../FormSimulasi";

export default async function DetailSetAturan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/aturan/penempatan/${id}`, PERAN_LIHAT_ATURAN_PENEMPATAN);
  const set = await db.setAturanPenempatan.findUnique({ where: { id }, include: { aturan: true } });
  if (!set) notFound();
  const ubah = set.status === "DRAF" && PERAN_KELOLA_HUKUM.includes(p.peran);
  const jenis = await db.konfigurasiJenisRoom.findMany({ orderBy: { kode: "asc" } });

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">
          Aturan penempatan versi {set.versi} {set.status === "DRAF" ? <Lencana warna="kuning">draf</Lencana> : <Lencana warna="hijau">terbit</Lencana>}
        </h1>
        <p className="text-sm text-slate-600">{set.berlakuMulai ? `Berlaku sejak ${fmtTanggal(set.berlakuMulai)}. ` : ""}{set.catatan}</p>
      </div>
      {ubah && (
        <Kartu judul="Parameter">
          <FormAksi aksi={simpanParamAturan} tombol="Simpan parameter" className="grid gap-3 sm:grid-cols-4" varian="sekunder">
            <input type="hidden" name="setId" value={set.id} />
            <Isian label="Skor cukup" name="skorCukup" type="number" defaultValue={set.skorCukup} />
            <Isian label="Ambang keyakinan (0–1)" name="ambangKeyakinan" type="number" step="0.05" min={0} max={1} defaultValue={set.ambangKeyakinan} />
            <Isian label="Skor pendukung minimal" name="skorPendukungMin" type="number" defaultValue={set.skorPendukungMin} />
            <Isian label="Catatan" name="catatan" defaultValue={set.catatan ?? ""} />
          </FormAksi>
        </Kartu>
      )}
      <Kartu judul="Aturan"><TampilanSet set={set} bisaUbah={ubah} /></Kartu>
      {ubah && (
        <Kartu judul="Tambah aturan">
          <FormAksi aksi={tambahAturan} tombol="Tambah" className="grid gap-3 sm:grid-cols-3" varian="sekunder">
            <input type="hidden" name="setId" value={set.id} />
            <Pilihan label="Sinyal" name="jenisSinyal" opsi={Object.entries(LABEL_SINYAL)} />
            <Isian label="Nilai (kode UU / KODE_UU:nomor / kata|kata / rupiah)" name="nilai" />
            <Pilihan label="Room tujuan" name="jenisRoom" opsi={jenis.map((j) => [j.kode, `${j.kode} — ${j.nama}`])} />
            <Pilihan label="Peran room" name="peranRoom" opsi={[["UTAMA", "Utama"], ["PENDUKUNG", "Pendukung"]]} />
            <Isian label="Bobot" name="bobot" type="number" min={1} max={200} defaultValue={20} />
            <Isian label="Keterangan" name="keterangan" />
          </FormAksi>
        </Kartu>
      )}
      <Kartu judul="Simulasi"><FormSimulasi setId={set.id} /></Kartu>
      {ubah && (
        <Kartu judul="Terbitkan">
          <p className="mb-3 text-sm text-slate-600">Perkara baru dan perkara yang datanya berubah sejak tanggal berlaku akan dinilai dengan versi ini.</p>
          <FormAksi aksi={terbitkanAturan} tombol="Terbitkan versi" className="flex flex-wrap items-end gap-3" varian="sekunder">
            <input type="hidden" name="setId" value={set.id} />
            <Isian label="Berlaku mulai" name="berlakuMulai" type="date" defaultValue={isoTanggal(hariIniWib())} required />
          </FormAksi>
          <div className="mt-3">
            <FormAksi aksi={hapusDrafAturan} tombol="Hapus draf" varian="bahaya" className="" konfirmasi="Hapus draf aturan ini?">
              <input type="hidden" name="setId" value={set.id} />
            </FormAksi>
          </div>
        </Kartu>
      )}
    </div>
  );
}
