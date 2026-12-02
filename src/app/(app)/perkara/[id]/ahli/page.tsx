import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_AHLI_PERKARA } from "@/lib/peran";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { unsurDiterapkan } from "@/lib/berkas/matriks";
import { sisaHari } from "@/lib/rtls/layanan";
import { hakAhli, LABEL_STATUS_AHLI, periksaKonflik, saranBidang, statusSertifikasi, tenggatAktif } from "@/lib/ahli/layanan";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { FormPermintaan } from "./FormPermintaan";

export default async function HalamanAhli({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/ahli`, PERAN_AHLI_PERKARA);
  const h = await hakAhli(p, id);
  if (!h.perkara) notFound();
  const [daftar, saran, bidang, direktori, favorit, grup, tindakan] = await Promise.all([
    db.permintaanAhli.findMany({ where: { perkaraId: id }, include: { ahli: true, pertanyaan: true }, orderBy: { nomor: "asc" } }),
    saranBidang(id),
    db.bidangAhli.findMany({ orderBy: { urutan: "asc" } }),
    db.ahli.findMany({ where: { aktif: true }, orderBy: { nama: "asc" } }),
    p.roomId ? db.ahliFavorit.findMany({ where: { roomId: { in: [p.roomId, h.perkara.unitId ?? ""] } } }) : [],
    unsurDiterapkan(id),
    db.tindakanRtls.findMany({ where: { perkaraId: id, status: { not: "SELESAI" }, persetujuan: { not: "DITOLAK" } }, orderBy: { nomor: "asc" } }),
  ]);
  const fav = new Set(favorit.map((f) => f.ahliId));
  const kode = new Set(saran.map((b) => b.kode));
  const opsiAhli = await Promise.all(direktori.sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id))).map(async (a) => {
    const s = statusSertifikasi(a);
    const k = await periksaKonflik(a, id);
    return { id: a.id, label: `${fav.has(a.id) ? "★ " : ""}${a.nama} (${a.instansi})`, bidang: a.bidang, catatan: !s.berlaku ? `sertifikasi ${s.teks}` : k.length ? `konflik: ${k[0]}` : null };
  }));
  const namaBidang = new Map(bidang.map((b) => [b.kode, b.nama]));

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{h.perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Keterangan Ahli</h1>
        {saran.length > 0 && <p className="text-sm text-slate-600">Saran bidang dari pasal yang disangkakan: {saran.map((b) => <Lencana key={b.kode} warna="biru">{b.nama}</Lencana>)} <span className="text-xs">(saran — keputusan tetap penyidik)</span></p>}
      </div>
      <Tabel kepala={["#", "Ahli", "Status", "Tenggat tahap", "Pertanyaan"]}>
        {daftar.map((x) => {
          const t = tenggatAktif(x);
          const s = t?.[1] ? sisaHari(t[1]) : null;
          return (
            <tr key={x.id}>
              <td className="px-4 py-2"><Link className="underline" href={`/perkara/${id}/ahli/${x.id}`}>#{x.nomor}</Link></td>
              <td className="px-4 py-2">{x.ahli.nama}<span className="block text-xs text-slate-500">{namaBidang.get(x.bidangKode)}</span></td>
              <td className="px-4 py-2"><Lencana warna={x.status === "BAP_SELESAI" ? "hijau" : x.status === "DITOLAK" || x.status === "DIBATALKAN" ? "abu" : "biru"}>{LABEL_STATUS_AHLI[x.status]}</Lencana></td>
              <td className="px-4 py-2 text-xs">{t?.[1] ? <>{t[0]}: {fmtTanggal(t[1])} {s !== null && <Lencana warna={s < 0 ? "merah" : s <= 3 ? "kuning" : "abu"}>{s < 0 ? `lewat ${-s} hari` : `H-${s}`}</Lencana>}</> : "—"}</td>
              <td className="px-4 py-2 text-xs">{x.pertanyaan.filter((q) => q.jawaban).length}/{x.pertanyaan.length} dijawab</td>
            </tr>
          );
        })}
        {daftar.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Belum ada permintaan Ahli.</td></tr>}
      </Tabel>
      {h.ubah && (
        <Kartu judul="Minta keterangan Ahli">
          <FormPermintaan
            perkaraId={id}
            ahli={opsiAhli}
            bidang={bidang.map((b) => ({ kode: b.kode, nama: b.nama, templat: b.templat, saran: kode.has(b.kode) }))}
            unsur={grup.map((g) => ({ label: g.label, unsur: g.unsur.map((u) => [u.id, u.teks] as [string, string]) }))}
            tindakan={tindakan.map((t) => [t.id, `#${t.nomor} ${t.tindakan.slice(0, 60)}`])}
          />
          <p className="mt-2 text-xs text-slate-500">Ahli dengan sertifikasi kedaluwarsa atau konflik kepentingan dengan para pihak tidak dapat dipilih.</p>
        </Kartu>
      )}
    </div>
  );
}
