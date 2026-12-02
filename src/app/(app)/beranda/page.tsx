import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { LABEL_PERAN, PERAN_DASBOR } from "@/lib/peran";
import { hitungDasbor } from "@/lib/dasbor";
import { jumlahBelumDibaca } from "@/lib/notifikasi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { Kartu, Lencana } from "@/components/Ui";
import { AlarmClock, ArrowRight, Bell, FolderOpen, Hourglass, type LucideIcon } from "lucide-react";

function sapaan() {
  const j = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Jakarta" }));
  return j < 11 ? "Selamat pagi" : j < 15 ? "Selamat siang" : j < 18 ? "Selamat sore" : "Selamat malam";
}

function Ringkas({ Ikon, label, nilai, bahaya }: { Ikon: LucideIcon; label: string; nilai: number; bahaya?: boolean }) {
  return (
    <div className="kartu flex items-center gap-4 p-4">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${bahaya ? "bg-red-50 text-red-600" : "bg-brand-50 text-brand-600"}`}><Ikon aria-hidden className="h-5 w-5" /></span>
      <span>
        <span className="block text-2xl font-semibold tabular-nums tracking-tight">{nilai}</span>
        <span className="block text-xs text-slate-500">{label}</span>
      </span>
    </div>
  );
}

export default async function Beranda({ searchParams }: { searchParams: Promise<{ ditolak?: string }> }) {
  const p = await bukaHalaman("/beranda");
  const { ditolak } = await searchParams;
  const [d, notif] = await Promise.all([PERAN_DASBOR.includes(p.peran) ? hitungDasbor(p) : null, jumlahBelumDibaca(p.id)]);

  return (
    <div className="max-w-4xl space-y-6">
      {ditolak && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-200">
          Anda tidak memiliki akses ke halaman tersebut. Percobaan akses tercatat di log audit.
        </p>
      )}
      <section className="skema-asli relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950 p-6 text-white shadow-[var(--shadow-angkat)] sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl" />
        <p className="relative text-sm text-brand-200">{sapaan()}</p>
        <h1 className="relative mt-1 text-2xl font-semibold sm:text-3xl">Selamat datang, {p.nama}</h1>
        <p className="relative mt-2 text-sm text-brand-100/90">
          {LABEL_PERAN[p.peran]} · NRP/ID {p.nrp}
          {p.loginTerakhir && ` · login ${p.loginTerakhir.toLocaleString("id-ID")}`}
        </p>
        <div className="relative mt-6 flex flex-wrap gap-2 text-sm">
          {d && <Link href="/dasbor" className="tombol bg-white px-3.5 py-2 text-brand-800 shadow-sm hover:bg-brand-50">Buka dasbor <ArrowRight aria-hidden className="h-4 w-4" /></Link>}
          {p.peran === "AHLI" && <Link href="/portal-ahli" className="tombol bg-white px-3.5 py-2 text-brand-800 shadow-sm hover:bg-brand-50">Buka portal Ahli <ArrowRight aria-hidden className="h-4 w-4" /></Link>}
          <Link href="/notifikasi" className="tombol bg-white/10 px-3.5 py-2 text-white ring-1 ring-inset ring-white/25 hover:bg-white/20"><Bell aria-hidden className="h-4 w-4" />Notifikasi{notif > 0 && ` (${notif} baru)`}</Link>
        </div>
      </section>

      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Ringkas Ikon={FolderOpen} label="Perkara aktif" nilai={d.aktif} />
            <Ringkas Ikon={AlarmClock} label="Tindakan RTLS lewat/≤ H-3" nilai={d.perhatian.length} bahaya={d.perhatian.length > 0} />
            {p.peran !== "PENYIDIK" && <Ringkas Ikon={Hourglass} label="Menunggu persetujuan" nilai={d.menungguPersetujuan} />}
          </div>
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
