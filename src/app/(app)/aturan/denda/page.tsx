import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_HUKUM } from "@/lib/peran";
import { ROMAWI, rupiah } from "@/lib/hukum/ancaman";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { isoTanggal, hariIniWib } from "@/lib/hukum/form";
import { kategoriDendaBerlaku } from "@/lib/hukum/versi";
import { FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { buatDrafDenda, hapusDrafDenda, terbitkanDenda } from "../actions";

export default async function KategoriDenda() {
  const p = await bukaHalaman("/aturan/denda", PERAN_LIHAT_HUKUM);
  const kelola = PERAN_KELOLA_HUKUM.includes(p.peran);
  const [semua, berlaku] = await Promise.all([db.setKategoriDenda.findMany({ orderBy: { versi: "desc" } }), kategoriDendaBerlaku()]);
  const draf = semua.find((s) => s.status === "DRAF");
  const sekarang = new Date();
  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Kategori denda I–VIII</h1>
        <p className="text-sm text-slate-600">Ancaman denda KUHP baru ditampilkan sebagai kategori beserta nominal dari versi yang berlaku.</p>
      </div>
      <Tabel kepala={["Versi", "Status", "Berlaku mulai", ...ROMAWI.map((r) => `Kat. ${r}`), ""]}>
        {semua.map((s) => (
          <tr key={s.id}>
            <td className="px-4 py-2">v{s.versi}</td>
            <td className="px-4 py-2">
              {s.status === "DRAF" ? <Lencana warna="kuning">draf</Lencana> : s.id === berlaku?.id ? <Lencana warna="hijau">berlaku</Lencana> : s.berlakuMulai > sekarang ? <Lencana warna="biru">terjadwal</Lencana> : <Lencana>lama</Lencana>}
            </td>
            <td className="whitespace-nowrap px-4 py-2 text-xs">{fmtTanggal(s.berlakuMulai)}</td>
            {s.nominal.map((n, i) => <td key={i} className="whitespace-nowrap px-4 py-2 text-xs">{rupiah(n)}</td>)}
            <td className="px-4 py-2">
              {kelola && s.status === "DRAF" && (
                <div className="flex flex-col gap-2">
                  <FormAksi aksi={terbitkanDenda} tombol="Terbitkan" varian="sekunder" className="flex flex-col gap-1">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="date" name="berlakuMulai" defaultValue={isoTanggal(s.berlakuMulai)} className="rounded-lg border border-slate-300 px-1 text-xs" />
                  </FormAksi>
                  <FormAksi aksi={hapusDrafDenda} tombol="Hapus" varian="bahaya" className="">
                    <input type="hidden" name="id" value={s.id} />
                  </FormAksi>
                </div>
              )}
            </td>
          </tr>
        ))}
      </Tabel>
      {kelola && !draf && berlaku && (
        <Kartu judul="Buat versi baru">
          <FormAksi aksi={buatDrafDenda} tombol="Simpan sebagai draf" className="grid gap-3 sm:grid-cols-4">
            {berlaku.nominal.map((n, i) => <Isian key={i} label={`Kategori ${ROMAWI[i]} (Rp)`} name={`k${i + 1}`} inputMode="numeric" defaultValue={String(n)} required />)}
            <div className="sm:col-span-3"><Isian label="Dasar hukum perubahan" name="dasarHukum" required /></div>
            <Isian label="Berlaku mulai" name="berlakuMulai" type="date" defaultValue={isoTanggal(hariIniWib())} required />
          </FormAksi>
        </Kartu>
      )}
    </div>
  );
}
