import Link from "next/link";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { INSTANSI, modeInstansi, type Instansi } from "@/lib/integrasi/layanan";
import { Lencana, Tabel } from "@/components/Ui";

/** Ringkasan status integrasi per instansi & log terakhir (Wassidik, Direktur, tim hukum). */
export default async function StatusIntegrasi() {
  await bukaHalaman("/integrasi", ["WASSIDIK", "DIREKTUR", "PENGELOLA_ATURAN"]);
  const [log, hitung] = await Promise.all([
    db.pesanIntegrasi.findMany({ orderBy: { dibuatPada: "desc" }, take: 50, include: { perkara: { select: { nomorLp: true } } } }),
    db.pesanIntegrasi.groupBy({ by: ["instansi", "status"], _count: true }),
  ]);
  return (
    <div className="max-w-6xl space-y-4">
      <h1 className="text-2xl font-semibold">Integrasi instansi</h1>
      <p className="text-sm text-slate-600">Mode diatur lewat <code>INTEGRASI_&lt;INSTANSI&gt;_MODE</code> (SIMULASI / HTTP / NONAKTIF). Mode HTTP memakai kontrak generik bertanda tangan HMAC sampai spesifikasi API & MoU instansi tersedia.</p>
      <Tabel kepala={["Instansi", "Mode", "Terkirim", "Gagal", "Masuk menunggu"]}>
        {(Object.keys(INSTANSI) as Instansi[]).map((i) => {
          const n = (s: string) => hitung.find((h) => h.instansi === i && h.status === s)?._count ?? 0;
          const m = modeInstansi(i);
          return <tr key={i}><td className="px-4 py-2">{INSTANSI[i]}</td><td className="px-4 py-2"><Lencana warna={m === "HTTP" ? "hijau" : m === "SIMULASI" ? "kuning" : "abu"}>{m.toLowerCase()}</Lencana></td><td className="px-4 py-2">{n("TERKIRIM")}</td><td className="px-4 py-2">{n("GAGAL")}</td><td className="px-4 py-2">{n("DITERIMA")}</td></tr>;
        })}
      </Tabel>
      <Tabel kepala={["Waktu", "Instansi", "Jenis", "Perkara", "Status"]}>
        {log.map((m) => <tr key={m.id}><td className="px-4 py-2 text-xs">{m.dibuatPada.toLocaleString("id-ID")}</td><td className="px-4 py-2 text-xs">{INSTANSI[m.instansi as Instansi]} · {m.arah.toLowerCase()}</td><td className="px-4 py-2 text-xs">{m.jenis}</td><td className="px-4 py-2 text-xs">{m.perkaraId ? <Link className="underline" href={`/perkara/${m.perkaraId}/integrasi`}>{m.perkara?.nomorLp}</Link> : "—"}</td><td className="px-4 py-2 text-xs">{m.status.toLowerCase()}</td></tr>)}
      </Tabel>
    </div>
  );
}
