import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil, rentan } from "@/lib/perkara/tampil";
import { evaluasiDiversi, hakHak, kepatuhanDiversi, kepatuhanKeluarga, kepatuhanSesi } from "@/lib/hak/layanan";
import { Centang, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { diversiAksi, jadwalAksi, keluargaAksi, lindungAksi, pihakAksi } from "./actions";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export default async function HalamanHak({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/hak`, ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"]);
  const h = await hakHak(p, id);
  if (!h.perkara) notFound();
  const perkara = h.perkara;
  const [pihak, sesi, tahanan, dokumen, perlindungan, diversi] = await Promise.all([
    db.pihak.findMany({ where: { perkaraId: id, jenis: "ORANG" }, orderBy: { urutan: "asc" } }),
    db.sesiPemeriksaan.findMany({ where: { perkaraId: id }, include: { pihak: true }, orderBy: { jadwal: "desc" } }),
    db.tahanan.findMany({ where: { perkaraId: id }, include: { pihak: true, tahap: { orderBy: { urutan: "asc" } }, pemberitahuan: { orderBy: { waktu: "asc" } } } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" } }),
    db.perlindunganKorban.findMany({ where: { pihak: { perkaraId: id } } }),
    db.diversi.findMany({ where: { perkaraId: id } }),
  ]);
  const nama = (x: (typeof pihak)[number]) => namaTampil(x, perkara.tempusMulai);
  const opsiDok = (jenis: string, pihakId?: string): [string, string][] => [["", "—"], ...dokumen.filter((d) => d.jenisKode === jenis && (!pihakId || !d.pihakId || d.pihakId === pihakId)).map((d) => [d.id, d.judul] as [string, string])];
  const anak = await Promise.all(pihak.filter((x) => x.peran === "TERSANGKA").map(async (x) => ({ x, ev: await evaluasiDiversi(x.id) })));

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Hak para pihak</h1>
        <p className="text-sm text-slate-600">Pemenuhan hak didokumentasikan per pemeriksaan agar berkas tidak gugur di praperadilan atau persidangan. Daftar hak sementara — dikonfirmasi tim hukum.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Pemeriksaan</h2>
        <Tabel kepala={["#", "Pihak", "Jadwal", "Status", "Temuan"]}>
          {sesi.map((s) => {
            const t = kepatuhanSesi(s, s.pihak);
            return (
              <tr key={s.id}>
                <td className="px-4 py-2"><Link className="underline" href={`/perkara/${id}/hak/${s.id}`}>#{s.nomor}</Link></td>
                <td className="px-4 py-2">{nama(s.pihak)}<span className="block text-xs text-slate-500">{s.pihak.peran.toLowerCase()}</span></td>
                <td className="px-4 py-2 text-xs">{waktu(s.jadwal)}<br />{s.lokasi}</td>
                <td className="px-4 py-2"><Lencana warna={s.status === "SELESAI" ? "hijau" : s.status === "BATAL" ? "abu" : "biru"}>{s.status.toLowerCase()}</Lencana></td>
                <td className="px-4 py-2 text-xs">{s.status === "BATAL" ? "—" : t.length ? t.map((x) => <span key={x.kode} className="mr-1"><Lencana warna={x.warna}>{x.teks}</Lencana></span>) : <Lencana warna="hijau">hak terpenuhi</Lencana>}</td>
              </tr>
            );
          })}
          {sesi.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Belum ada pemeriksaan terjadwal.</td></tr>}
        </Tabel>
        {h.ubah && (
          <Kartu judul="Jadwalkan pemeriksaan">
            <FormAksi aksi={jadwalAksi} tombol="Jadwalkan" className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="perkaraId" value={id} />
              <Pilihan label="Pihak" name="pihakId" opsi={pihak.map((x) => [x.id, `${nama(x)} (${x.peran.toLowerCase()})`])} />
              <Isian label="Jadwal" name="jadwal" type="datetime-local" required />
              <Isian label="Lokasi" name="lokasi" required />
              <Isian label="Advokat (nama)" name="advokatNama" />
              <Isian label="Nomor induk advokat" name="advokatNomor" />
            </FormAksi>
            <p className="mt-2 text-xs text-slate-500">Pemeriksaan tersangka tanpa advokat, pihak berbahasa asing tanpa juru bahasa, disabilitas tanpa pendamping, atau anak tanpa Bapas/orang tua memunculkan peringatan ke atasan.</p>
          </Kartu>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Profil pihak (HK-04, HK-06, HK-07)</h2>
        {pihak.map((x) => {
          const l = perlindungan.find((y) => y.pihakId === x.id);
          return (
            <Kartu key={x.id} judul={<>{nama(x)} <span className="font-normal text-slate-500">· {x.peran.toLowerCase()}</span> {rentan(x, perkara.tempusMulai) && <Lencana warna="merah">rentan — identitas disamarkan</Lencana>} {x.disabilitas && <Lencana>disabilitas</Lencana>} {x.bahasaDipakai && <Lencana>bahasa: {x.bahasaDipakai}</Lencana>}</>}>
              {h.ubah && (
                <FormAksi aksi={pihakAksi} tombol="Simpan" varian="sekunder" className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="pihakId" value={x.id} />
                  <Isian label="Bahasa yang dipakai (kosong = Indonesia)" name="bahasaDipakai" defaultValue={x.bahasaDipakai ?? ""} />
                  <Centang name="rentanManual" label="Tandai rentan (samarkan identitas)" defaultChecked={x.rentanManual} />
                </FormAksi>
              )}
              {["KORBAN", "SAKSI", "PELAPOR"].includes(x.peran) && (
                <div className="mt-3 text-sm">
                  <p className="text-xs font-semibold uppercase text-slate-500">LPSK & restitusi (HK-07)</p>
                  {l ? <p>LPSK: {l.statusLpsk ? `${l.statusLpsk.toLowerCase()} (${l.nomorSuratLpsk ?? "-"}, ${fmtTanggal(l.rujukLpskPada)})` : "—"}{l.restitusiDiajukan && ` · restitusi diajukan Rp${Number(l.nilaiRestitusi ?? 0).toLocaleString("id-ID")}`}</p> : <p className="text-slate-500">Belum dicatat.</p>}
                  {h.ubah && (
                    <details className="mt-1"><summary className="cursor-pointer text-xs underline">Ubah</summary>
                      <FormAksi aksi={lindungAksi} tombol="Simpan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-3">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="pihakId" value={x.id} />
                        <Pilihan label="Status LPSK" name="statusLpsk" defaultValue={l?.statusLpsk ?? ""} opsi={[["", "—"], ["DIAJUKAN", "Diajukan"], ["DITERIMA", "Diterima"], ["DITOLAK", "Ditolak"]]} />
                        <Isian label="Tanggal rujukan" name="rujukLpskPada" type="date" defaultValue={l?.rujukLpskPada?.toISOString().slice(0, 10) ?? ""} />
                        <Isian label="Nomor surat" name="nomorSuratLpsk" defaultValue={l?.nomorSuratLpsk ?? ""} />
                        {x.peran === "KORBAN" && <Centang name="restitusiDiajukan" label="Restitusi diajukan" defaultChecked={l?.restitusiDiajukan} />}
                        {x.peran === "KORBAN" && <Isian label="Nilai restitusi (Rp)" name="nilaiRestitusi" inputMode="numeric" defaultValue={l?.nilaiRestitusi?.toString() ?? ""} />}
                        <Isian label="Catatan" name="catatan" defaultValue={l?.catatan ?? ""} />
                      </FormAksi>
                    </details>
                  )}
                </div>
              )}
            </Kartu>
          );
        })}
      </section>

      {tahanan.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Pemberitahuan keluarga (HK-05)</h2>
          {tahanan.map((t) => {
            const x = kepatuhanKeluarga(t);
            return (
              <Kartu key={t.id} judul={<>T-{t.nomor} · {namaTampil(t.pihak, perkara.tempusMulai)} {x ? <Lencana warna={x.warna}>{x.teks}</Lencana> : <Lencana warna="hijau">keluarga diberitahu</Lencana>}</>}>
                <ul className="text-sm">{t.pemberitahuan.map((b) => <li key={b.id}>{waktu(b.waktu)} · {b.cara.toLowerCase()} · {b.penerima} ({b.hubungan})</li>)}</ul>
                {h.ubah && (
                  <FormAksi aksi={keluargaAksi} tombol="Catat pemberitahuan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                    <Isian label="Waktu" name="waktu" type="datetime-local" required />
                    <Pilihan label="Cara" name="cara" opsi={[["TELEPON", "Telepon"], ["LANGSUNG", "Langsung"], ["PESAN", "Pesan singkat"], ["SURAT", "Surat"]]} />
                    <Isian label="Penerima" name="penerima" required />
                    <Isian label="Hubungan" name="hubungan" required />
                    <Pilihan label="Surat pemberitahuan (bila ada)" name="dokumenId" opsi={opsiDok("PEMBERITAHUAN_KELUARGA", t.pihakId)} />
                  </FormAksi>
                )}
              </Kartu>
            );
          })}
        </section>
      )}

      {anak.some((a) => a.ev.anak) && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Anak berkonflik dengan hukum — diversi (HK-08)</h2>
          {anak.filter((a) => a.ev.anak).map(({ x, ev }) => {
            const d = diversi.find((y) => y.pihakId === x.id) ?? null;
            const tm = kepatuhanDiversi(d, perkara.dibuatPada);
            return (
              <Kartu key={x.id} judul={<>{nama(x)} {tm ? <Lencana warna={tm.warna}>{tm.teks}</Lencana> : <Lencana warna="hijau">sesuai</Lencana>}</>}>
                <p className="text-sm">Ancaman maksimum pasal: {ev.maksBulan === 9999 ? "mati/seumur hidup" : `${ev.maksBulan} bulan`} → diversi {ev.wajibMenurutAncaman ? "wajib (kecuali pengulangan)" : "tidak wajib"}. {d && `Status: ${d.wajib ? "wajib" : `tidak wajib (${d.alasanTidakWajib})`}${d.dimulaiPada ? `, dimulai ${fmtTanggal(d.dimulaiPada)}` : ""}${d.hasil ? `, ${d.hasil.toLowerCase()}` : ""}.`}</p>
                {h.ubah && (
                  <FormAksi aksi={diversiAksi} tombol="Simpan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="pihakId" value={x.id} />
                    <Centang name="pengulangan" label="Pengulangan tindak pidana" />
                    <Isian label="Diversi dimulai" name="dimulaiPada" type="date" defaultValue={d?.dimulaiPada?.toISOString().slice(0, 10) ?? ""} />
                    <Pilihan label="Hasil" name="hasil" defaultValue={d?.hasil ?? ""} opsi={[["", "—"], ["BERHASIL", "Berhasil (kesepakatan)"], ["GAGAL", "Gagal"]]} />
                    <Isian label="Selesai" name="selesaiPada" type="date" defaultValue={d?.selesaiPada?.toISOString().slice(0, 10) ?? ""} />
                    <Pilihan label="Berita acara diversi" name="dokumenId" opsi={opsiDok("BA_DIVERSI", x.id)} />
                    <Isian label="Catatan" name="catatan" defaultValue={d?.catatan ?? ""} />
                  </FormAksi>
                )}
              </Kartu>
            );
          })}
        </section>
      )}
    </div>
  );
}
