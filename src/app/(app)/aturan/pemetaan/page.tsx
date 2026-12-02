import Link from "next/link";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_HUKUM } from "@/lib/peran";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { tambahPemetaan, ubahStatusPemetaan } from "../actions";

export default async function Pemetaan() {
  const p = await bukaHalaman("/aturan/pemetaan", PERAN_LIHAT_HUKUM);
  const kelola = PERAN_KELOLA_HUKUM.includes(p.peran);
  const judul = { select: { judul: true }, orderBy: { versi: "desc" as const }, take: 1 };
  const [daftar, lama, baru] = await Promise.all([
    db.pemetaanPasal.findMany({ include: { pasalLama: { include: { versi: judul } }, pasalBaru: { include: { versi: judul } } }, orderBy: [{ aktif: "desc" }, { dibuatPada: "asc" }] }),
    db.pasal.findMany({ where: { uuKode: "KUHP_LAMA" }, orderBy: { urutan: "asc" }, include: { versi: judul } }),
    db.pasal.findMany({ where: { uuKode: "KUHP_BARU" }, orderBy: { urutan: "asc" }, include: { versi: judul } }),
  ]);
  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Pemetaan pasal KUHP lama → KUHP baru</h1>
        <p className="text-sm text-slate-600">Dipakai untuk perkara dengan tempus delicti sebelum 2 Januari 2026: pasal lama dan baru ditampilkan berdampingan.</p>
      </div>
      <Tabel kepala={["KUHP lama", "KUHP baru", "Catatan", "Status", ""]}>
        {daftar.map((m) => (
          <tr key={m.id} className={m.aktif ? "" : "text-slate-400"}>
            <td className="px-4 py-2"><Link className="underline" href={`/aturan/pasal/${m.pasalLama.id}`}>Pasal {m.pasalLama.nomor}</Link> <span className="text-xs">{m.pasalLama.versi[0]?.judul}</span></td>
            <td className="px-4 py-2"><Link className="underline" href={`/aturan/pasal/${m.pasalBaru.id}`}>Pasal {m.pasalBaru.nomor}</Link> <span className="text-xs">{m.pasalBaru.versi[0]?.judul}</span></td>
            <td className="px-4 py-2 text-xs">{m.catatan}</td>
            <td className="px-4 py-2">{m.aktif ? <Lencana warna="hijau">aktif</Lencana> : <Lencana>nonaktif</Lencana>}</td>
            <td className="px-4 py-2">
              {kelola && (
                <FormAksi aksi={ubahStatusPemetaan} tombol={m.aktif ? "Nonaktifkan" : "Aktifkan"} varian="sekunder" className="">
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="aktif" value={String(!m.aktif)} />
                </FormAksi>
              )}
            </td>
          </tr>
        ))}
      </Tabel>
      {kelola && (
        <Kartu judul="Tambah pemetaan">
          <FormAksi aksi={tambahPemetaan} tombol="Simpan pemetaan" className="grid gap-3 sm:grid-cols-3">
            <Pilihan label="Pasal KUHP lama" name="pasalLamaId" opsi={lama.map((x) => [x.id, `${x.nomor} — ${x.versi[0]?.judul ?? ""}`])} />
            <Pilihan label="Pasal KUHP baru" name="pasalBaruId" opsi={baru.map((x) => [x.id, `${x.nomor} — ${x.versi[0]?.judul ?? ""}`])} />
            <Isian label="Catatan" name="catatan" />
          </FormAksi>
        </Kartu>
      )}
    </div>
  );
}
