import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM } from "@/lib/peran";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu } from "@/components/Ui";
import { IsianVersi } from "../IsianVersi";
import { tambahPasal } from "../../actions";

export default async function PasalBaru() {
  await bukaHalaman("/aturan/pasal/baru", PERAN_KELOLA_HUKUM);
  const uu = await db.undangUndang.findMany({ orderBy: { kode: "asc" } });
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Tambah pasal</h1>
      <p className="text-sm text-slate-600">Pasal baru disimpan sebagai draf versi 1 dan baru dipakai setelah diterbitkan.</p>
      <Kartu>
        <FormAksi aksi={tambahPasal} tombol="Simpan sebagai draf">
          <div className="grid gap-3 sm:grid-cols-2">
            <Pilihan label="Undang-undang" name="uuKode" opsi={uu.map((u) => [u.kode, `${u.singkatan} (${u.nomor})`])} />
            <Isian label="Nomor pasal (mis. 476 atau 30 jo. 46)" name="nomor" required />
          </div>
          <IsianVersi />
        </FormAksi>
      </Kartu>
    </div>
  );
}
