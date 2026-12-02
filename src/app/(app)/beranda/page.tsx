import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { LABEL_PERAN, PERAN_DASBOR } from "@/lib/peran";
import { hitungDasbor } from "@/lib/dasbor";
import { jumlahBelumDibaca } from "@/lib/notifikasi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { Kartu, Lencana } from "@/components/Ui";

export default async function Beranda({ searchParams }: { searchParams: Promise<{ ditolak?: string }> }) {
  const p = await bukaHalaman("/beranda");
  const { ditolak } = await searchParams;
  const [d, notif] = await Promise.all([PERAN_DASBOR.includes(p.peran) ? hitungDasbor(p) : null, jumlahBelumDibaca(p.id)]);

  return (
    <div className="max-w-3xl space-y-6">
      {ditolak && (
        <p role="alert" className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Anda tidak memiliki akses ke halaman tersebut. Percobaan akses tercatat di log audit.
        </p>
      )}
      <div>
        <h1 className="text-2xl font-semibold">Selamat datang, {p.nama}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {LABEL_PERAN[p.peran]} · NRP/ID {p.nrp}
          {p.loginTerakhir && ` · login ${p.loginTerakhir.toLocaleString("id-ID")}`}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {d && <Link href="/dasbor" className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Buka dasbor</Link>}
        {p.peran === "AHLI" && <Link href="/portal-ahli" className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Buka portal Ahli</Link>}
        <Link href="/notifikasi" className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100">Notifikasi{notif > 0 && ` (${notif} baru)`}</Link>
      </div>

      {d && (
        <>
          <p className="text-sm text-slate-700">
            {d.aktif} perkara aktif · {d.perhatian.length} tindakan RTLS lewat/≤ H-3
            {p.peran !== "PENYIDIK" && ` · ${d.menungguPersetujuan} menunggu persetujuan`}
          </p>
          <Kartu judul={`Tindakan RTLS saya (${d.tugasSaya.length})`}>
            {d.tugasSaya.length === 0 ? <p className="text-sm text-slate-500">Tidak ada tindakan aktif.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {d.tugasSaya.slice(0, 10).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link className="hover:underline" href={`/perkara/${t.perkaraId}/rtls`}><span className="font-mono text-xs text-slate-500">{t.nomorLp}</span> · #{t.nomor} {t.tindakan}</Link>
                    <Lencana warna={t.sisa <= 3 ? "merah" : t.sisa <= 7 ? "kuning" : "abu"}>{fmtTanggal(t.tenggat)}</Lencana>
                  </li>
                ))}
              </ul>
            )}
          </Kartu>
        </>
      )}
    </div>
  );
}
