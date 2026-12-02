import Link from "next/link";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_HUKUM } from "@/lib/peran";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { Lencana, Tabel } from "@/components/Ui";

export default async function DaftarPasal({ searchParams }: { searchParams: Promise<{ uu?: string; q?: string }> }) {
  const p = await bukaHalaman("/aturan/pasal", PERAN_LIHAT_HUKUM);
  const { uu, q } = await searchParams;
  const [daftarUU, pasal] = await Promise.all([
    db.undangUndang.findMany({ orderBy: { kode: "asc" } }),
    db.pasal.findMany({
      where: {
        ...(uu ? { uuKode: uu } : {}),
        ...(q ? { OR: [{ nomor: { contains: q, mode: "insensitive" } }, { versi: { some: { judul: { contains: q, mode: "insensitive" } } } }] } : {}),
      },
      orderBy: [{ uuKode: "asc" }, { urutan: "asc" }, { nomor: "asc" }],
      include: { uu: true, versi: { orderBy: { versi: "desc" } } },
    }),
  ]);
  const sekarang = new Date();

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pasal</h1>
        {PERAN_KELOLA_HUKUM.includes(p.peran) && (
          <Link href="/aturan/pasal/baru" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white">Tambah pasal</Link>
        )}
      </div>
      <form className="flex flex-wrap items-end gap-2 text-sm">
        <select name="uu" defaultValue={uu ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua UU</option>
          {daftarUU.map((u) => <option key={u.kode} value={u.kode}>{u.singkatan}</option>)}
        </select>
        <input name="q" defaultValue={q ?? ""} placeholder="Nomor atau nama tindak pidana" className="rounded-md border border-slate-300 px-2 py-1.5" />
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Cari</button>
      </form>
      <Tabel kepala={["UU", "Pasal", "Tindak pidana", "Versi berlaku", "Status"]}>
        {pasal.map((x) => {
          const berlaku = x.versi.filter((v) => v.status === "TERBIT" && v.berlakuMulai <= sekarang).sort((a, b) => +b.berlakuMulai - +a.berlakuMulai)[0];
          const terjadwal = x.versi.find((v) => v.status === "TERBIT" && v.berlakuMulai > sekarang);
          const draf = x.versi.find((v) => v.status === "DRAF");
          return (
            <tr key={x.id}>
              <td className="px-4 py-2 text-xs">{x.uu.singkatan}</td>
              <td className="px-4 py-2"><Link className="underline" href={`/aturan/pasal/${x.id}`}>{x.nomor}</Link></td>
              <td className="px-4 py-2">{(berlaku ?? x.versi[0]).judul}</td>
              <td className="px-4 py-2 text-xs">{berlaku ? `v${berlaku.versi} sejak ${fmtTanggal(berlaku.berlakuMulai)}` : "—"}</td>
              <td className="space-x-1 px-4 py-2">
                {terjadwal && <Lencana warna="biru">v{terjadwal.versi} terjadwal</Lencana>}
                {draf && <Lencana warna="kuning">draf v{draf.versi}</Lencana>}
              </td>
            </tr>
          );
        })}
      </Tabel>
    </div>
  );
}
