import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { aksesPendukung, BAGIAN_PENDUKUNG } from "@/lib/lintas/pendukung";
import { BAGIAN } from "@/lib/dokumen/tampil";
import { ekspor } from "@/lib/kronologis/layanan";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { Kartu, Peringatan } from "@/components/Ui";

export default async function PerkaraPendukung({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/pendukung/${id}`, ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR"]);
  const perkara = await aksesPendukung(p, id);
  if (!perkara) notFound();
  const [dokumen, naratif] = await Promise.all([
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF", jenis: { bagian: { in: BAGIAN_PENDUKUNG } } }, include: { jenis: true, versi: { orderBy: { versi: "desc" }, take: 1 } }, orderBy: { dibuatPada: "asc" } }),
    ekspor(id, "naratif"),
  ]);
  return (
    <div className="max-w-5xl space-y-4">
      <div><p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p><h1 className="text-2xl font-semibold">{perkara.judul}</h1></div>
      <Peringatan warna="biru">Akses room pendukung (RM-04): hanya baca, terbatas pada bagian {BAGIAN.filter(([b]) => BAGIAN_PENDUKUNG.includes(b)).map(([, l]) => l).join(", ")}.</Peringatan>
      <Kartu judul="Kronologis"><pre className="max-h-96 overflow-auto whitespace-pre-wrap text-sm">{naratif}</pre></Kartu>
      <Kartu judul="Dokumen">
        <ul className="space-y-1 text-sm">{dokumen.map((d) => <li key={d.id}>{d.jenis.nama}: {d.judul}{d.tanggalDokumen && ` · ${fmtTanggal(d.tanggalDokumen)}`} {d.versi[0] && <a className="underline" href={`/api/pendukung/${id}/${d.versi[0].id}`}>Buka</a>}</li>)}</ul>
      </Kartu>
    </div>
  );
}
