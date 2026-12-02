import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_HUKUM } from "@/lib/peran";
import { kategoriDendaBerlaku, setAturanBerlaku } from "@/lib/hukum/versi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Peringatan, Tabel } from "@/components/Ui";
import { tambahUU } from "./actions";

export default async function RingkasanAturan() {
  const p = await bukaHalaman("/aturan", PERAN_LIHAT_HUKUM);
  const kelola = PERAN_KELOLA_HUKUM.includes(p.peran);
  const [uu, jumlahPasal, draf, pemetaan, denda, aturan] = await Promise.all([
    db.undangUndang.findMany({ orderBy: [{ jenis: "asc" }, { kode: "asc" }], include: { _count: { select: { pasal: true } } } }),
    db.pasal.count(),
    db.pasalVersi.count({ where: { status: "DRAF" } }),
    db.pemetaanPasal.count({ where: { aktif: true } }),
    kategoriDendaBerlaku(),
    setAturanBerlaku(),
  ]);

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Basis data hukum</h1>
        <p className="text-sm text-slate-600">
          Pasal, pemetaan, denda, dan aturan penempatan dikelola tim hukum tanpa rilis aplikasi. Setiap perubahan menjadi versi baru dengan
          tanggal berlaku; versi yang sudah terbit tidak dapat diubah.
        </p>
      </div>
      <Peringatan>Data awal berasal dari PRD dan <b>wajib diverifikasi tim hukum</b> pasal per pasal sebelum dipakai sebagai data produksi.</Peringatan>
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Pasal", jumlahPasal],
          ["Draf menunggu terbit", draf],
          ["Pemetaan lama → baru aktif", pemetaan],
          ["Aturan penempatan berlaku", aturan ? `versi ${aturan.versi}` : "—"],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      {denda && <p className="text-sm text-slate-600">Kategori denda berlaku: versi {denda.versi} sejak {fmtTanggal(denda.berlakuMulai)} ({denda.dasarHukum}).</p>}

      <Tabel kepala={["Kode", "Undang-undang", "Nomor", "Berlaku", "Pasal"]}>
        {uu.map((u) => (
          <tr key={u.kode}>
            <td className="px-4 py-2 font-mono text-xs">{u.kode}</td>
            <td className="px-4 py-2">{u.singkatan} <span className="text-slate-500">— {u.nama}</span></td>
            <td className="px-4 py-2">{u.nomor}</td>
            <td className="px-4 py-2 text-xs">{fmtTanggal(u.berlakuMulai)}{u.berlakuSampai && ` s.d. ${fmtTanggal(u.berlakuSampai)}`}</td>
            <td className="px-4 py-2">{u._count.pasal}</td>
          </tr>
        ))}
      </Tabel>

      {kelola && (
        <Kartu judul="Tambah undang-undang">
          <FormAksi aksi={tambahUU} tombol="Tambah UU" className="grid gap-3 sm:grid-cols-3">
            <Isian label="Kode (mis. UU_PERBANKAN)" name="kode" required />
            <Isian label="Singkatan" name="singkatan" required />
            <Isian label="Nomor (mis. UU 10/1998)" name="nomor" required />
            <Isian label="Nama lengkap" name="nama" required />
            <Pilihan label="Jenis" name="jenis" opsi={[["KHUSUS", "UU khusus"], ["KUHP", "KUHP"]]} />
            <Isian label="Berlaku mulai" name="berlakuMulai" type="date" required />
          </FormAksi>
        </Kartu>
      )}
    </div>
  );
}
