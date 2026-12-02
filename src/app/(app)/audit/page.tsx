import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_LIHAT_AUDIT } from "@/lib/peran";
import { whereAuditLog } from "@/lib/akses";

const PER_HALAMAN = 50;

type Cari = { aksi?: string; nrp?: string; hal?: string };

export default async function HalamanAudit({ searchParams }: { searchParams: Promise<Cari> }) {
  const p = await bukaHalaman("/audit", PERAN_LIHAT_AUDIT);
  const cakupanAudit = await whereAuditLog(p);
  if (!cakupanAudit) return <p className="text-sm text-slate-600">Anda belum ditempatkan di room.</p>;
  const { aksi, nrp, hal } = await searchParams;
  const halaman = Math.max(1, Number(hal) || 1);

  const where: Prisma.AuditLogWhereInput = {
    AND: [cakupanAudit, ...(aksi ? [{ aksi }] : []), ...(nrp ? [{ pengguna: { nrp } }] : [])],
  };
  const [total, data, daftarAksi] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (halaman - 1) * PER_HALAMAN,
      take: PER_HALAMAN,
      include: { pengguna: { select: { nrp: true, nama: true } } },
    }),
    db.auditLog.findMany({ where: cakupanAudit, distinct: ["aksi"], select: { aksi: true }, orderBy: { aksi: "asc" } }),
  ]);
  const jmlHalaman = Math.max(1, Math.ceil(total / PER_HALAMAN));
  const tautan = (h: number) => `/audit?${new URLSearchParams({ ...(aksi && { aksi }), ...(nrp && { nrp }), hal: String(h) })}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Log audit</h1>
        <p className="text-sm text-slate-600">{p.peran === "WASSIDIK" ? "Semua room" : "Room Anda"} · catatan tidak dapat diubah atau dihapus. Total {total.toLocaleString("id-ID")} entri.</p>
      </div>

      <form className="flex flex-wrap items-end gap-3 text-sm">
        <label>
          <span className="mb-1 block text-slate-600">Aksi</span>
          <select name="aksi" defaultValue={aksi ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
            <option value="">Semua</option>
            {daftarAksi.map((a) => <option key={a.aksi}>{a.aksi}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-slate-600">NRP / ID</span>
          <input name="nrp" defaultValue={nrp ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5" />
        </label>
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Saring</button>
      </form>

      <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Waktu</th>
              <th className="px-3 py-2">Pengguna</th>
              <th className="px-3 py-2">Aksi</th>
              <th className="px-3 py-2">Objek</th>
              <th className="px-3 py-2">Detail</th>
              <th className="px-3 py-2">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((l) => (
              <tr key={l.id.toString()}>
                <td className="whitespace-nowrap px-3 py-2">{l.waktu.toLocaleString("id-ID")}</td>
                <td className="px-3 py-2">{l.pengguna ? `${l.pengguna.nama} (${l.pengguna.nrp})` : "—"}</td>
                <td className="px-3 py-2 font-mono text-xs">{l.aksi}</td>
                <td className="px-3 py-2">{l.objekJenis ? `${l.objekJenis} ${l.objekId ?? ""}` : "—"}</td>
                <td className="max-w-xs truncate px-3 py-2 font-mono text-xs text-slate-600">{l.detail ? JSON.stringify(l.detail) : ""}</td>
                <td className="px-3 py-2 text-xs text-slate-500">{l.ip ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3 text-sm">
        {halaman > 1 && <Link href={tautan(halaman - 1)} className="underline">← Sebelumnya</Link>}
        <span className="text-slate-500">Halaman {halaman} dari {jmlHalaman}</span>
        {halaman < jmlHalaman && <Link href={tautan(halaman + 1)} className="underline">Berikutnya →</Link>}
      </div>
    </div>
  );
}
