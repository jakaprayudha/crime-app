import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { cakupan, jalurRoom, teksJalur } from "@/lib/akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { hitungDasbor, KATEGORI, LABEL_KATEGORI, type Risiko } from "@/lib/dasbor";
import { PERAN_DASBOR } from "@/lib/peran";
import { Kartu, Lencana, Tabel } from "@/components/Ui";

const WARNA_RISIKO: Record<Risiko, "merah" | "kuning" | "hijau"> = { tinggi: "merah", sedang: "kuning", rendah: "hijau" };
const teksSisa = (s: number) => (s < 0 ? `lewat ${-s} hari` : s === 0 ? "hari ini" : `H-${s}`);

function Angka({ label, nilai, href, kunci, ket }: { label: string; nilai: React.ReactNode; href?: string; kunci?: string; ket?: string }) {
  const isi = (
    <div className={`kartu h-full p-4 transition-all ${href ? "hover:-translate-y-0.5 hover:shadow-[var(--shadow-angkat)]" : ""}`}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums" data-kartu={kunci} data-jumlah={typeof nilai === "number" ? nilai : undefined}>{nilai}</p>
      {ket && <p className="mt-1 text-xs leading-relaxed text-slate-500">{ket}</p>}
    </div>
  );
  return href ? <Link href={href}>{isi}</Link> : isi;
}

export default async function Dasbor() {
  const p = await bukaHalaman("/dasbor", PERAN_DASBOR);
  const [d, c] = await Promise.all([hitungDasbor(p), cakupan(p)]);
  const lingkup = c.jenis === "SEMUA" ? "Semua room" : c.jenis === "ROOM" ? teksJalur(await jalurRoom(c.akar)) : c.alasan;
  const atasan = p.peran !== "PENYIDIK";
  const berisiko = d.progres.filter((x) => x.risiko !== "rendah").sort((a, b) => (a.risiko === b.risiko ? 0 : a.risiko === "tinggi" ? -1 : 1));

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dasbor</h1>
          <p className="text-sm text-slate-600">{lingkup}</p>
        </div>
        <Link href="/dasbor/laporan" className="tombol tombol-sekunder px-3 py-1.5 text-sm">Laporan bulanan</Link>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Angka label="Perkara aktif" nilai={d.aktif} href="/perkara?status=AKTIF" kunci="AKTIF" ket={`dari ${d.total} perkara dalam cakupan`} />
        <Angka label="RTLS tepat waktu" nilai={d.tepatWaktu.persen === null ? "—" : `${d.tepatWaktu.persen}%`} ket={d.tepatWaktu.dinilai ? `${d.tepatWaktu.tepat} dari ${d.tepatWaktu.dinilai} tindakan jatuh tempo · target ≥ 85%` : "belum ada tindakan jatuh tempo"} />
        <Angka label="Rata-rata P-19 per berkas" nilai={d.rataP19 === null ? "—" : d.rataP19.toFixed(2)} ket={`${d.totalP19} P-19 dari ${d.dikirim} berkas yang pernah dikirim`} />
        <Angka label="Tindakan lewat / ≤ H-3" nilai={d.perhatian.length} ket={`${d.perhatian.filter((t) => t.sisa < 0).length} lewat tenggat`} />
        <Angka label="Permintaan Ahli tertunda" nilai={d.ahli.tertunda} ket={`${d.ahli.lewat} melewati tenggat tahap`} />
        <Angka label="Mendekati batas penahanan" nilai={d.tahanan.dekat + d.tahanan.harusBebas} ket={`${d.tahanan.dekat} tahanan ≤ H-7 · ${d.tahanan.harusBebas} harus dibebaskan demi hukum · ${d.tahanan.aktif} tahanan aktif`} />
        {atasan && <Angka label="Menunggu persetujuan" nilai={d.menungguPersetujuan} ket="tindakan RTLS diajukan bawahan" />}
        <Angka label="Semua perkara" nilai={d.total} href="/perkara" kunci="SEMUA" />
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {KATEGORI.map((k) => <Angka key={k} label={LABEL_KATEGORI[k]} nilai={d.jumlah[k]} href={`/perkara?status=${k}`} kunci={k} />)}
      </section>

      {d.tugasSaya.length > 0 && (
        <Kartu judul={`Tindakan RTLS saya (${d.tugasSaya.length})`}>
          <ul className="divide-y divide-slate-100 text-sm">
            {d.tugasSaya.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link className="hover:underline" href={`/perkara/${t.perkaraId}/rtls`}><span className="font-mono text-xs text-slate-500">{t.nomorLp}</span> · #{t.nomor} {t.tindakan}</Link>
                <Lencana warna={t.sisa < 0 || t.sisa <= 3 ? "merah" : t.sisa <= 7 ? "kuning" : "abu"}>{fmtTanggal(t.tenggat)} · {teksSisa(t.sisa)}</Lencana>
              </li>
            ))}
          </ul>
        </Kartu>
      )}

      <Kartu judul={`Tindakan lewat atau ≤ H-3 tenggat (${d.perhatian.length})`}>
        {d.perhatian.length === 0 ? <p className="text-sm text-slate-500">Tidak ada.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {d.perhatian.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link className="hover:underline" href={`/perkara/${t.perkaraId}/rtls`}><span className="font-mono text-xs text-slate-500">{t.nomorLp}</span> · #{t.nomor} {t.tindakan} <span className="text-slate-500">— PJ {t.pj.nama}</span></Link>
                <Lencana warna={t.sisa < 0 ? "merah" : "kuning"}>{teksSisa(t.sisa)}</Lencana>
              </li>
            ))}
          </ul>
        )}
      </Kartu>

      {d.perUnit.length > 1 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Per room</h2>
          <Tabel kepala={["Room", "Perkara", "Aktif", "P-21", "RTLS tepat waktu", "Rata-rata P-19", "Risiko tinggi"]}>
            {d.perUnit.map((u) => (
              <tr key={u.unitId ?? "triase"}>
                <td className="px-4 py-2">{u.nama}</td>
                <td className="px-4 py-2"><Link className="underline" href={u.unitId ? `/perkara?unitId=${u.unitId}` : "/perkara?status=TRIASE"} data-unit={u.unitId ?? "TRIASE"} data-jumlah={u.total}>{u.total}</Link></td>
                <td className="px-4 py-2">{u.aktif}</td>
                <td className="px-4 py-2">{u.p21}</td>
                <td className="px-4 py-2">{u.tepatWaktu === null ? "—" : `${u.tepatWaktu}%`}</td>
                <td className="px-4 py-2">{u.rataP19 === null ? "—" : u.rataP19.toFixed(2)}</td>
                <td className="px-4 py-2">{u.risikoTinggi ? <Lencana warna="merah">{u.risikoTinggi}</Lencana> : 0}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-medium">
              <td className="px-4 py-2">Total</td><td className="px-4 py-2">{d.total}</td><td className="px-4 py-2">{d.aktif}</td><td className="px-4 py-2">{d.jumlah.P21}</td>
              <td className="px-4 py-2">{d.tepatWaktu.persen === null ? "—" : `${d.tepatWaktu.persen}%`}</td><td className="px-4 py-2">{d.rataP19 === null ? "—" : d.rataP19.toFixed(2)}</td>
              <td className="px-4 py-2">{d.progres.filter((x) => x.risiko === "tinggi").length}</td>
            </tr>
          </Tabel>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Progres per perkara</h2>
        <p className="text-sm text-slate-600">{berisiko.length} perkara berisiko lewat tenggat. Merah: tahanan harus dibebaskan atau ≤ H-3, tindakan lewat tenggat, atau target P-21 terlampaui; kuning: tahanan ≤ H-7, tindakan ≤ H-3, atau target P-21 ≤ 14 hari.</p>
        <Tabel kepala={["Perkara", "Status", "Unsur terbukti", "RTLS selesai", "Target P-21", "Risiko"]}>
          {[...berisiko, ...d.progres.filter((x) => x.risiko === "rendah")].map((x) => (
            <tr key={x.id}>
              <td className="px-4 py-2"><Link className="underline" href={`/perkara/${x.id}/rtls`}><span className="font-mono text-xs">{x.nomorLp}</span></Link><span className="block text-xs text-slate-600">{x.judul}</span></td>
              <td className="px-4 py-2 text-xs">{LABEL_KATEGORI[x.kategori]}</td>
              <td className="px-4 py-2 text-xs">
                {x.unsurTotal ? <>{x.unsurTerbukti}/{x.unsurTotal} ({x.persenUnsur}%)<div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${x.persenUnsur}%` }} /></div></> : "—"}
              </td>
              <td className="px-4 py-2 text-xs">
                {x.persenRtls === null ? "—" : <>{x.rtlsSelesai}/{x.rtlsAktif} ({x.persenRtls}%)<div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${x.persenRtls}%` }} /></div></>}
                {x.menunggu > 0 && <span className="block text-amber-700">{x.menunggu} menunggu persetujuan</span>}
              </td>
              <td className="px-4 py-2 text-xs">{x.targetP21 ? fmtTanggal(x.targetP21) : "—"}</td>
              <td className="px-4 py-2 text-xs">
                <Lencana warna={WARNA_RISIKO[x.risiko]}>{x.risiko}</Lencana>
                {x.alasan.length > 0 && <span className="block text-slate-600">{x.alasan.join("; ")}</span>}
              </td>
            </tr>
          ))}
          {d.progres.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Belum ada perkara dalam cakupan Anda.</td></tr>}
        </Tabel>
      </section>
    </div>
  );
}
