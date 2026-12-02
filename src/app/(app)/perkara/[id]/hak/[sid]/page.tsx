import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { namaTampil } from "@/lib/perkara/tampil";
import { daftarHak, hakHak, JENIS_PENDAMPING, kepatuhanSesi } from "@/lib/hak/layanan";
import { Centang, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana } from "@/components/Ui";
import { advokatAksi, batalAksi, hakAksi, pendampingAksi, rekamanAksi, selesaiAksi } from "../actions";

export default async function SesiPemeriksaan({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const p = await bukaHalaman(`/perkara/${id}/hak/${sid}`, ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"]);
  const h = await hakHak(p, id);
  const s = h.perkara ? await db.sesiPemeriksaan.findFirst({ where: { id: sid, perkaraId: id }, include: { pihak: true } }) : null;
  if (!s || !h.perkara) notFound();
  const dokumen = await db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF", OR: [{ pihakId: s.pihakId }, { pihakId: null }] } });
  const opsi = (jenis: string): [string, string][] => [["", "—"], ...dokumen.filter((d) => d.jenisKode === jenis).map((d) => [d.id, d.judul] as [string, string])];
  const hak = daftarHak(s.pihak.peran);
  const temuan = kepatuhanSesi(s, s.pihak);
  const pd = (s.pendamping as { jenis: string; nama: string; instansi?: string }[]) ?? [];
  const ubah = h.ubah && s.status === "DIJADWALKAN";
  const ids = (<><input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="sesiId" value={s.id} /></>);
  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <Link href={`/perkara/${id}/hak`} className="text-sm underline">← Hak pihak</Link>
        <h1 className="mt-1 text-2xl font-semibold">Pemeriksaan #{s.nomor}: {namaTampil(s.pihak, h.perkara.tempusMulai)}</h1>
        <p className="text-sm text-slate-600">{s.pihak.peran.toLowerCase()} · {s.jadwal.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "full", timeStyle: "short" })} · {s.lokasi} · <Lencana>{s.status.toLowerCase()}</Lencana></p>
        <p className="mt-1 flex flex-wrap gap-1">{temuan.length ? temuan.map((t) => <Lencana key={t.kode} warna={t.warna}>{t.teks}</Lencana>) : <Lencana warna="hijau">hak terpenuhi</Lencana>}</p>
      </div>

      <Kartu judul="HK-01 Pemberitahuan hak (ditandatangani pihak)">
        {ubah ? (
          <FormAksi aksi={hakAksi} tombol="Simpan" varian="sekunder" className="space-y-2">
            {ids}
            {hak.map((x) => <Centang key={x.kode} name="kode" value={x.kode} label={x.teks} defaultChecked={s.hakDiberitahukan.includes(x.kode)} />)}
            <Pilihan label="Berita acara pemberitahuan hak (bertanda tangan)" name="hakDokumenId" defaultValue={s.hakDokumenId ?? ""} opsi={opsi("PEMBERITAHUAN_HAK")} />
          </FormAksi>
        ) : <ul className="list-disc pl-5 text-sm">{hak.map((x) => <li key={x.kode} className={s.hakDiberitahukan.includes(x.kode) ? "" : "text-red-700"}>{x.teks}{!s.hakDiberitahukan.includes(x.kode) && " (tidak)"}</li>)}</ul>}
      </Kartu>

      {s.pihak.peran === "TERSANGKA" && (
        <Kartu judul="HK-02 Pendampingan advokat">
          <p className="mb-2 text-sm">{s.advokatNama ? `${s.advokatNama} (${s.advokatNomor ?? "-"}) — ${s.advokatHadir ? "hadir" : "tidak hadir"}` : "Belum dicatat"}{s.penolakanDokumenId && " · tersangka menolak didampingi (surat pernyataan)"}</p>
          {ubah && (
            <FormAksi aksi={advokatAksi} tombol="Simpan" varian="sekunder" className="grid gap-2 sm:grid-cols-2">
              {ids}
              <Isian label="Nama advokat" name="nama" defaultValue={s.advokatNama ?? ""} />
              <Isian label="Nomor induk advokat" name="nomor" defaultValue={s.advokatNomor ?? ""} />
              <Centang name="hadir" label="Hadir mendampingi" defaultChecked={s.advokatHadir} />
              <Pilihan label="Atau: surat pernyataan tidak didampingi" name="penolakanDokumenId" defaultValue={s.penolakanDokumenId ?? ""} opsi={opsi("PENOLAKAN_ADVOKAT")} />
            </FormAksi>
          )}
        </Kartu>
      )}

      <Kartu judul="HK-04 / HK-08 Pendamping, juru bahasa, Bapas">
        <ul className="text-sm">{pd.map((x, i) => <li key={i}>{JENIS_PENDAMPING[x.jenis as keyof typeof JENIS_PENDAMPING]}: {x.nama}{x.instansi && ` (${x.instansi})`}</li>)}{!pd.length && <li className="text-slate-500">Tidak ada.</li>}</ul>
        {ubah && (
          <FormAksi aksi={pendampingAksi} tombol="Simpan pendamping" varian="sekunder" className="mt-2 space-y-2">
            {ids}
            {[...pd, { jenis: "", nama: "", instansi: "" }, { jenis: "", nama: "", instansi: "" }].map((x, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-3">
                <Pilihan label="Jenis" name="jenis" defaultValue={x.jenis} opsi={[["", "—"], ...Object.entries(JENIS_PENDAMPING)]} />
                <Isian label="Nama" name="nama" defaultValue={x.nama} />
                <Isian label="Instansi" name="instansi" defaultValue={x.instansi ?? ""} />
              </div>
            ))}
          </FormAksi>
        )}
      </Kartu>

      <Kartu judul="HK-03 Rekaman audio-video">
        {s.rekamanSha256 ? (
          <p className="text-sm">{s.rekamanKunci ? <a className="underline" href={`/api/rekaman/${s.id}`}>{s.rekamanNama}</a> : `Disimpan di: ${s.rekamanLokasi}`} <span className="block break-all font-mono text-xs">SHA-256 {s.rekamanSha256}</span></p>
        ) : h.ubah && s.status !== "BATAL" ? (
          <FormAksi aksi={rekamanAksi} tombol="Simpan rekaman" varian="sekunder" className="grid gap-2 sm:grid-cols-3">
            {ids}
            <Isian label="File rekaman (MP4/WebM/MP3/M4A/WAV)" name="berkas" type="file" accept="audio/*,video/*" />
            <Isian label="Atau SHA-256 rekaman di media terpisah" name="sha256" />
            <Isian label="Lokasi media" name="lokasi" />
          </FormAksi>
        ) : <p className="text-sm text-slate-500">Belum ada rekaman.</p>}
      </Kartu>

      {ubah && (
        <Kartu judul="Selesaikan pemeriksaan">
          <FormAksi aksi={selesaiAksi} tombol="Selesai — tautkan BAP sesi ini" className="flex flex-wrap items-end gap-2">
            {ids}
            <Pilihan label="BAP" name="bapDokumenId" opsi={opsi(s.pihak.peran === "TERSANGKA" ? "BAP_TERSANGKA" : "BAP_SAKSI")} />
          </FormAksi>
          <details className="mt-3 text-sm"><summary className="cursor-pointer text-red-700 underline">Batalkan sesi</summary>
            <FormAksi aksi={batalAksi} tombol="Batalkan" varian="bahaya" className="mt-2 flex items-end gap-2">{ids}<Isian label="Alasan" name="alasan" required /></FormAksi>
          </details>
        </Kartu>
      )}
      {s.bapDokumenId && <p className="text-sm">BAP sesi: <Link className="underline" href={`/perkara/${id}/dokumen/${s.bapDokumenId}`}>buka</Link></p>}
    </div>
  );
}
