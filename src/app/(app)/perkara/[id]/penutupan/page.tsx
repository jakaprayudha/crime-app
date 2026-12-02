import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, jalurRoom, teksJalur, wherePerkara } from "@/lib/akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { ALASAN_SP3, evaluasiRj, LABEL_STATUS_PENUTUPAN, RINCIAN_DEMI_HUKUM } from "@/lib/penutupan/layanan";
import { LABEL_OBJEK } from "@/lib/praperadilan/layanan";
import { bolehPutuskanPelimpahan } from "@/lib/penempatan/tempatkan";
import { LABEL_STATUS_PERKARA } from "@/lib/berkas/kelengkapan";
import { Area, Centang, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { jadwalAksi, kirimAksi, pelimpahanAksi, praperadilanAksi, putuskanAksi, putusanAksi, usulAksi } from "./actions";

export default async function HalamanPenutupan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/penutupan`, ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"]);
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } });
  if (!perkara) notFound();
  const [ubah, rj, penutupan, prap, dokumen, bisaLimpah] = await Promise.all([
    bolehUbahPerkara(p, perkara), evaluasiRj(id),
    db.penutupan.findMany({ where: { perkaraId: id }, include: { pemberitahuan: true }, orderBy: { dibuatPada: "desc" } }),
    db.praperadilan.findMany({ where: { perkaraId: id }, orderBy: { dibuatPada: "desc" } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" } }),
    bolehPutuskanPelimpahan(p, perkara.unitId),
  ]);
  const opsi = (jenis: string): [string, string][] => [["", "— pilih —"], ...dokumen.filter((d) => d.jenisKode === jenis).map((d) => [d.id, d.judul] as [string, string])];
  const aktif = penutupan.find((x) => x.status === "USULAN" || x.status === "DISETUJUI_KANIT");
  const rooms = bisaLimpah ? await db.room.findMany({ where: { aktif: true, tingkat: { in: ["SUBDIT", "DIREKTORAT"] } }, orderBy: { kode: "asc" } }) : [];
  const opsiRoom = await Promise.all(rooms.map(async (r) => [r.id, teksJalur(await jalurRoom(r))] as [string, string]));
  const ids = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const bisaTutup = ["PENYIDIKAN", "P19"].includes(perkara.status);

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Penutupan perkara, praperadilan & pelimpahan</h1>
        <p className="text-sm">Status: <b>{LABEL_STATUS_PERKARA[perkara.status] ?? perkara.status}</b></p>
      </div>

      <Kartu judul={<>Keadilan restoratif (B-10) <Lencana warna="kuning">saran</Lencana></>}>
        {rj.memenuhi ? <p className="text-sm text-green-800">Perkara <b>memenuhi syarat</b> keadilan restoratif berdasarkan pasal, ancaman, dan status residivis.</p>
          : <><p className="text-sm">Tidak memenuhi syarat RJ:</p><ul className="list-disc pl-5 text-sm text-slate-700">{rj.gagal.map((g) => <li key={g}>{g}</li>)}</ul></>}
      </Kartu>

      {penutupan.map((x) => (
        <Kartu key={x.id} judul={<>{x.jenis === "RJ" ? "Penyelesaian keadilan restoratif" : "SP3"} <Lencana warna={x.status === "FINAL" ? "hijau" : x.status === "DITOLAK" ? "merah" : "kuning"}>{LABEL_STATUS_PENUTUPAN[x.status]}</Lencana></>}>
          <p className="text-sm">{x.jenis === "SP3" ? ALASAN_SP3[x.alasan as keyof typeof ALASAN_SP3] : `Pemohon: ${x.pemohon}`}{x.rincian && ` — ${x.rincian}`}{x.dasarHukum && ` · Dasar: ${x.dasarHukum}`}</p>
          {x.jenis === "RJ" && <p className="text-xs text-slate-600">Pertemuan: {(x.pertemuan as { tanggal: string; hadir: string; tokoh?: string }[]).map((m) => `${m.tanggal} (${m.hadir}${m.tokoh ? `; tokoh: ${m.tokoh}` : ""})`).join(" · ")} · pemenuhan {x.pemenuhanTerverifikasi ? "terverifikasi" : "belum diverifikasi"}</p>}
          {x.catatanKeputusan && <p className="text-xs text-slate-600">Catatan: {x.catatanKeputusan}</p>}
          {(x.status === "USULAN" || x.status === "DISETUJUI_KANIT") && x.diusulkanOlehId !== p.id && ((x.status === "USULAN" && p.peran === "KANIT") || (x.status === "DISETUJUI_KANIT" && (p.peran === "KASUBDIT" || p.peran === "DIREKTUR"))) && (
            <FormAksi aksi={putuskanAksi} tombol="Simpan keputusan" varian="sekunder" className="mt-3 grid gap-2 sm:grid-cols-[12rem_1fr]">
              {ids("perkaraId", id)}{ids("penutupanId", x.id)}
              <Pilihan label={x.status === "USULAN" ? "Keputusan Kanit" : "Keputusan akhir"} name="keputusan" opsi={[["setuju", "Setujui"], ["tolak", "Tolak"]]} />
              <Isian label="Catatan (wajib bila menolak)" name="catatan" />
              {x.jenis === "RJ" && x.status === "USULAN" && <Centang name="verifikasi" label="Kesepakatan & pemenuhan kewajiban telah diverifikasi" />}
            </FormAksi>
          )}
          {x.status === "FINAL" && (
            <div className="mt-3 space-y-2 text-sm">
              <p className="font-medium">Pemberitahuan</p>
              {x.pemberitahuan.map((b) => (
                <div key={b.id} className="rounded-lg p-2 ring-1 ring-slate-200">
                  <p>{b.penerima.replace("_", " ").toLowerCase()}: {b.namaTujuan} · <a className="underline" href={`/perkara/${id}/penutupan/surat/${b.id}`}>Surat (PDF)</a> · {b.dikirimPada ? <Lencana warna="hijau">dikirim {fmtTanggal(b.dikirimPada)}{b.diterimaPada && `, diterima ${fmtTanggal(b.diterimaPada)}`}</Lencana> : <Lencana warna="kuning">belum dikirim</Lencana>}</p>
                  {ubah && !b.diterimaPada && (
                    <FormAksi aksi={kirimAksi} tombol="Catat" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-4">
                      {ids("perkaraId", id)}{ids("pemberitahuanId", b.id)}
                      <Pilihan label="Cara" name="cara" opsi={[["LANGSUNG", "Langsung"], ["POS", "Pos"], ["KURIR", "Kurir"], ["ELEKTRONIK", "Elektronik"]]} />
                      <Isian label="Dikirim" name="dikirimPada" type="date" required />
                      <Isian label="Diterima" name="diterimaPada" type="date" />
                      <Pilihan label="Tanda terima" name="dokumenBuktiId" opsi={opsi("BUKTI_PEMBERITAHUAN")} />
                    </FormAksi>
                  )}
                </div>
              ))}
            </div>
          )}
        </Kartu>
      ))}

      {ubah && bisaTutup && !aktif && (
        <Kartu judul="Usulkan penutupan perkara">
          <FormAksi aksi={usulAksi} tombol="Ajukan usulan" className="grid gap-3 sm:grid-cols-2">
            {ids("perkaraId", id)}
            <Pilihan label="Jalur" name="jenis" opsi={[["SP3", "SP3 — penghentian penyidikan"], ...(rj.memenuhi ? [["RJ", "Keadilan restoratif"] as [string, string]] : [])]} />
            <Pilihan label="Alasan SP3 (daftar baku)" name="alasan" opsi={[["", "— (RJ: kosongkan) —"], ...Object.entries(ALASAN_SP3)]} />
            <Pilihan label="Rincian demi hukum" name="rincian" opsi={[["", "—"], ...RINCIAN_DEMI_HUKUM.map((r) => [r, r] as [string, string])]} />
            <Isian label="Dasar hukum" name="dasarHukum" />
            <Pilihan label="Notulen gelar perkara (wajib)" name="gelarDokumenId" opsi={opsi("NOTULEN_GELAR")} />
            <Isian label="Pemohon RJ" name="pemohon" />
            <div className="sm:col-span-2"><Area label="Pertemuan perdamaian (RJ) — satu per baris: YYYY-MM-DD | yang hadir | tokoh" name="pertemuan" rows={3} /></div>
            <Pilihan label="Kesepakatan perdamaian (RJ)" name="kesepakatanDokumenId" opsi={opsi("KESEPAKATAN_RJ")} />
            <Pilihan label="Bukti pemenuhan kewajiban (RJ)" name="pemenuhanDokumenId" opsi={opsi("PEMENUHAN_RJ")} />
          </FormAksi>
          <p className="mt-2 text-xs text-slate-500">Persetujuan: Kanit, lalu keputusan akhir Kasubdit/Direktur. Tersangka yang ditahan harus dibebaskan sebelum perkara ditutup.</p>
        </Kartu>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Praperadilan</h2>
        {prap.map((x) => (
          <Kartu key={x.id} judul={<>{x.nomorPerkaraPn} · {LABEL_OBJEK[x.objek]} {x.putusan && <Lencana warna={x.putusan === "DIKABULKAN" ? "merah" : "hijau"}>{x.putusan.toLowerCase().replace("_", " ")}</Lencana>}</>}>
            <p className="text-sm">Pemohon {x.pemohon} · {x.pengadilan} · kuasa hukum {x.kuasaHukum} · sidang: {x.jadwalSidang.map((j) => fmtTanggal(j)).join(", ") || "-"}</p>
            {x.amar && <p className="text-sm">Amar: {x.amar}</p>}
            <p className="mt-1 text-sm"><a className="underline" href={`/perkara/${id}/penutupan/paket/${x.id}`}>Unduh paket jawaban (PDF)</a></p>
            {ubah && !x.putusan && (
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <FormAksi aksi={jadwalAksi} tombol="Tambah jadwal" varian="sekunder" className="flex items-end gap-2">{ids("perkaraId", id)}{ids("praperadilanId", x.id)}<Isian label="Jadwal sidang" name="jadwal" type="datetime-local" required /></FormAksi>
                <FormAksi aksi={putusanAksi} tombol="Catat putusan" varian="sekunder" className="space-y-2">
                  {ids("perkaraId", id)}{ids("praperadilanId", x.id)}
                  <Pilihan label="Putusan" name="putusan" opsi={[["DITOLAK", "Ditolak"], ["DIKABULKAN", "Dikabulkan"], ["GUGUR", "Gugur"], ["TIDAK_DITERIMA", "Tidak dapat diterima"]]} />
                  <Isian label="Tanggal" name="tanggal" type="date" required />
                  <Isian label="Ringkasan amar" name="amar" required />
                  <Pilihan label="Dokumen putusan" name="dokumenId" opsi={opsi("PUTUSAN_PRAPERADILAN")} />
                </FormAksi>
              </div>
            )}
          </Kartu>
        ))}
        {ubah && (
          <Kartu judul="Catat permohonan praperadilan">
            <FormAksi aksi={praperadilanAksi} tombol="Catat" varian="sekunder" className="grid gap-2 sm:grid-cols-3">
              {ids("perkaraId", id)}
              <Pilihan label="Objek" name="objek" opsi={Object.entries(LABEL_OBJEK)} />
              <Isian label="Pemohon" name="pemohon" required />
              <Isian label="Nomor perkara PN" name="nomorPerkaraPn" required />
              <Isian label="Pengadilan negeri" name="pengadilan" required />
              <Isian label="Kuasa hukum Polri" name="kuasaHukum" required />
              <Isian label="Sidang pertama" name="jadwal" type="datetime-local" />
            </FormAksi>
          </Kartu>
        )}
      </section>

      {bisaLimpah && !["P21", "SP3", "SELESAI_RJ"].includes(perkara.status) && (
        <Kartu judul="Ajukan pelimpahan ke room lain (RM-05)">
          <Peringatan warna="biru">Pelimpahan berlaku setelah diterima Kasubdit/Direktur room tujuan. Seluruh berkas, kronologis, RTLS, dan riwayat penempatan tetap utuh.</Peringatan>
          <FormAksi aksi={pelimpahanAksi} tombol="Ajukan pelimpahan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-2">
            {ids("perkaraId", id)}
            <Pilihan label="Room tujuan" name="roomTujuanId" opsi={opsiRoom} />
            <Isian label="Alasan" name="alasan" required minLength={20} />
          </FormAksi>
        </Kartu>
      )}
    </div>
  );
}
