import Link from "next/link";
import { LABEL_STATUS_PERKARA } from "@/lib/berkas/kelengkapan";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_BUAT_PERKARA, PERAN_LIHAT_PERKARA } from "@/lib/peran";
import { cakupan, jalurRoom, tampilanTerbatas, teksJalur } from "@/lib/akses";
import { LABEL_KATEGORI, whereDaftar, type FilterDaftar } from "@/lib/dasbor";
import { Lencana, Tabel } from "@/components/Ui";

export default async function DaftarPerkara({ searchParams }: { searchParams: Promise<FilterDaftar> }) {
  const p = await bukaHalaman("/perkara", PERAN_LIHAT_PERKARA);
  const f = await searchParams;
  // Filter yang sama dipakai dasbor → angka dasbor = jumlah di daftar (US-06)
  const [c, where] = await Promise.all([cakupan(p), whereDaftar(p, f)]);
  const terbatas = tampilanTerbatas(p);
  const daftar = await db.perkara.findMany({ where, include: { unit: true, kesatuan: true }, orderBy: { dibuatPada: "desc" } });
  const unitFilter = f.unitId ? await db.room.findUnique({ where: { id: f.unitId } }) : null;
  const jalur = new Map(await Promise.all(daftar.map(async (x) => [x.id, x.unit ? teksJalur((await jalurRoom(x.unit)).slice(1)) : `${x.kesatuan.nama} · triase`] as const)));

  return (
    <div className="max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Perkara</h1>
          <p className="text-sm text-slate-600">
            {c.jenis === "SEMUA" ? "Semua room (hanya baca)" : c.jenis === "ROOM" ? `Cakupan: ${teksJalur(await jalurRoom(c.akar))}` : c.alasan}
            {" · "}<span data-jumlah-daftar={daftar.length}>{daftar.length} perkara</span>{terbatas && " · tampilan terbatas (sampul & penomoran)"}
          </p>
          {(f.status || unitFilter) && (
            <p className="mt-1 text-sm">
              Saringan: {f.status && <Lencana warna="biru">{LABEL_KATEGORI[f.status as keyof typeof LABEL_KATEGORI] ?? f.status}</Lencana>}{" "}
              {unitFilter && <Lencana warna="biru">{unitFilter.nama}</Lencana>}{" "}
              <Link className="underline" href="/perkara">hapus saringan</Link>
            </p>
          )}
        </div>
        {PERAN_BUAT_PERKARA.includes(p.peran) && <Link href="/perkara/baru" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white">Perkara baru</Link>}
      </div>
      {!terbatas && (
        <form className="flex flex-wrap items-center gap-2 text-sm">
          {f.unitId && <input type="hidden" name="unitId" value={f.unitId} />}
          <select name="status" defaultValue={f.status ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
            <option value="">Semua status</option>
            {(["AKTIF", "TRIASE", "PENYIDIKAN", "BERKAS_DIKIRIM", "P19", "P21", "SELESAI_RJ", "SP3"] as const).map((k) => <option key={k} value={k}>{LABEL_KATEGORI[k]}</option>)}
          </select>
          <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Saring</button>
        </form>
      )}
      <Tabel kepala={["Nomor LP", "Perkara", "Room", ...(terbatas ? [] : ["Status"])]}>
        {daftar.map((x) => (
          <tr key={x.id}>
            <td className="whitespace-nowrap px-4 py-2 font-mono text-xs"><Link href={`/perkara/${x.id}`} className="underline">{x.nomorLp}</Link></td>
            <td className="px-4 py-2">{x.judul}</td>
            <td className="px-4 py-2 text-slate-600">{jalur.get(x.id)}</td>
            {!terbatas && (
              <td className="space-x-1 px-4 py-2">
                {x.statusPenempatan === "TRIASE" ? <Lencana warna="kuning">triase</Lencana> : <Lencana>{LABEL_STATUS_PERKARA[x.status] ?? x.status}</Lencana>}
                {x.rezimKuhp === "PERALIHAN" && <Lencana warna="kuning">peralihan</Lencana>}
              </td>
            )}
          </tr>
        ))}
        {daftar.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Belum ada perkara dalam cakupan Anda.</td></tr>}
      </Tabel>
    </div>
  );
}
