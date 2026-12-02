import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { peranDenganHak } from "@/lib/matriks-akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil } from "@/lib/perkara/tampil";
import { isoTanggal } from "@/lib/rtls/layanan";
import {
  ALASAN_BEBAS, daftarTahanan, hakTahanan, LABEL_JENIS_TAHANAN, LABEL_PEMBERI, LABEL_STATUS_TAHANAN, periksaDemiHukum, ringkasTahanan,
} from "@/lib/tahanan/layanan";
import { Area, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan, Tabel } from "@/components/Ui";
import { abaikanAksi, ajukanAksi, bebasAksi, catatAksi, keputusanAksi, putuskanAbaikanAksi, tahapAksi } from "./actions";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const OPSI_JENIS: [string, string][] = Object.entries(LABEL_JENIS_TAHANAN);
const WARNA_STATUS = { AKTIF: "biru", HARUS_DIBEBASKAN: "merah", DIBEBASKAN: "abu", DISERAHKAN_TAHAP_II: "hijau" } as const;

function Sisa({ s, penangkapan }: { s: { habis: boolean; jam: number; hari: number }; penangkapan: boolean }) {
  if (s.habis) return <Lencana warna="merah">masa habis</Lencana>;
  if (penangkapan || s.jam < 24) return <Lencana warna={s.jam < 6 ? "merah" : "kuning"}>{s.jam} jam lagi</Lencana>;
  return <Lencana warna={s.hari <= 3 ? "merah" : s.hari <= 7 ? "kuning" : "abu"}>{s.hari === 0 ? "berakhir hari ini" : `H-${s.hari}`}</Lencana>;
}

export default async function HalamanTahanan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/tahanan`, peranDenganHak("TAHANAN", "L"));
  const h = await hakTahanan(p, id);
  if (!h.perkara) notFound();
  await periksaDemiHukum({ perkaraId: id }); // TH-04: status selalu terkini saat dibuka
  const perkara = h.perkara;
  const [daftar, batas, tersangka, dokumen] = await Promise.all([
    daftarTahanan(id),
    db.batasPenahanan.findMany({ orderBy: { urutan: "asc" } }),
    db.pihak.findMany({ where: { perkaraId: id, peran: "TERSANGKA", jenis: "ORANG" }, orderBy: { urutan: "asc" } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, include: { jenis: true }, orderBy: { dibuatPada: "desc" } }),
  ]);
  const ringkas = await Promise.all(daftar.map((t) => ringkasTahanan(t, new Date(), batas)));
  const dok = (jenis: string[], pihakId?: string): [string, string][] => [["", "— pilih surat —"], ...dokumen.filter((d) => jenis.includes(d.jenisKode) && (!pihakId || !d.pihakId || d.pihakId === pihakId)).map((d) => [d.id, `${d.judul}${d.nomorSurat ? ` · ${d.nomorSurat}` : ""}`] as [string, string])];
  const ditahan = new Set(daftar.filter((t) => t.status === "AKTIF" || t.status === "HARUS_DIBEBASKAN").map((t) => t.pihakId));
  const bebasDitahan = tersangka.filter((x) => !ditahan.has(x.id));
  const awal = batas.filter((b) => b.setelah.includes("AWAL"));
  const hariIni = isoTanggal(new Date());
  const terverifikasi = batas.every((b) => b.terverifikasi);

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Penangkapan & penahanan</h1>
      </div>
      {!terverifikasi && <Peringatan>Batas waktu memakai angka sementara (KUHAP lama/UU SPPA) dan belum diverifikasi tim hukum terhadap KUHAP baru.</Peringatan>}

      {daftar.length === 0 && <p className="text-sm text-slate-500">Belum ada tersangka yang ditangkap/ditahan.</p>}
      {daftar.map((t, i) => {
        const r = ringkas[i];
        const nama = namaTampil(t.pihak, perkara.tempusMulai);
        const aktif = t.status === "AKTIF";
        const perpanjangan = r.berikut.filter((b) => b.pemberi !== "PENYIDIK");
        const lanjutPenyidik = r.berikut.filter((b) => b.pemberi === "PENYIDIK");
        const abaikan = t.abaikan as { kode: string; nomorKeputusan: string; tanggalKeputusan: string; alasan: string; olehId: string; olehNama: string } | null;
        return (
          <Kartu key={t.id} judul={<>T-{t.nomor} · {nama}{t.anak && <span className="ml-2"><Lencana warna="kuning">anak</Lencana></span>}</>} aksi={<Lencana warna={WARNA_STATUS[t.status]}>{LABEL_STATUS_TAHANAN[t.status]}</Lencana>}>
            <div className="space-y-4 text-sm">
              {r.terakhir && (aktif || t.status === "HARUS_DIBEBASKAN") && (
                <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
                  <div><p className="text-xs text-slate-500">Tahap saat ini</p><p className="font-medium">{r.terakhir.kode && t.tahap[t.tahap.length - 1].nama}</p></div>
                  <div><p className="text-xs text-slate-500">Berakhir</p><p className="font-medium">{waktu(r.terakhir.berakhir)} WIB</p>{r.sisa && <Sisa s={r.sisa} penangkapan={r.terakhir.jenis === "PENANGKAPAN"} />}</div>
                  <div><p className="text-xs text-slate-500">Lama dalam tahanan</p><p className="font-medium">{r.hariDitahan} hari</p></div>
                  <div><p className="text-xs text-slate-500">Batas maksimum (bila semua perpanjangan dikabulkan)</p><p className="font-medium">{r.maksimum ? fmtTanggal(r.maksimum) : "—"}</p></div>
                </div>
              )}
              {t.status === "HARUS_DIBEBASKAN" && (
                <Peringatan warna="merah">
                  Masa {t.tahap[t.tahap.length - 1].nama.toLowerCase()} habis {waktu(t.tahap[t.tahap.length - 1].berakhir)} WIB tanpa perpanjangan. Tersangka <b>harus dibebaskan demi hukum</b>.
                  Penanda ini hanya dapat diabaikan dengan persetujuan atasan, bila perpanjangan sebenarnya diberikan sebelum masa berakhir.
                </Peringatan>
              )}
              {(t.status === "DIBEBASKAN" || t.status === "DISERAHKAN_TAHAP_II") && t.dibebaskanPada && (
                <p>
                  {ALASAN_BEBAS[t.alasanBebas as keyof typeof ALASAN_BEBAS] ?? t.alasanBebas} · {waktu(t.dibebaskanPada)} WIB · {r.hariDitahan} hari dalam tahanan
                  {t.catatanBebas && ` · ${t.catatanBebas}`}
                  {t.terlambatJam ? <span className="ml-2"><Lencana warna="merah">terlambat {t.terlambatJam} jam dari batas</Lencana></span> : null}
                </p>
              )}

              <Tabel kepala={["Tahap", "Mulai", "Berakhir", "Batas", "Jenis / lokasi", "Dasar surat"]}>
                {t.tahap.map((x) => (
                  <tr key={x.id}>
                    <td className="px-4 py-2">{x.nama}</td>
                    <td className="px-4 py-2 text-xs">{waktu(x.mulai)}</td>
                    <td className="px-4 py-2 text-xs">{waktu(x.berakhir)}</td>
                    <td className="px-4 py-2 text-xs">{x.hari} hari</td>
                    <td className="px-4 py-2 text-xs">{x.jenisTahanan ? `${LABEL_JENIS_TAHANAN[x.jenisTahanan]}${x.lokasi ? ` · ${x.lokasi}` : ""}` : "—"}</td>
                    <td className="px-4 py-2 text-xs">{x.dokumen.judul}{x.dokumen.nomorSurat && ` · ${x.dokumen.nomorSurat}`}</td>
                  </tr>
                ))}
              </Tabel>

              {t.pengajuan.length > 0 && (
                <div>
                  <h3 className="mb-1 font-medium">Pengajuan perpanjangan</h3>
                  <ul className="space-y-2">
                    {t.pengajuan.map((a) => (
                      <li key={a.id} className="rounded-md p-2 ring-1 ring-slate-200">
                        <p className="flex flex-wrap items-center gap-2">
                          {batas.find((b) => b.kode === a.kode)?.nama} · ke {LABEL_PEMBERI[a.ditujukan as keyof typeof LABEL_PEMBERI]} · {a.nomorSurat} · {fmtTanggal(a.tanggal)}
                          <Lencana warna={a.status === "DIKABULKAN" ? "hijau" : a.status === "DITOLAK" ? "merah" : "kuning"}>{a.status.toLowerCase()}</Lencana>
                          <a className="underline" href={`/perkara/${id}/tahanan/surat/${a.id}`}>Unduh surat (PDF)</a>
                        </p>
                        {a.catatanKeputusan && <p className="text-xs text-slate-600">Catatan: {a.catatanKeputusan}</p>}
                        {a.status === "DIAJUKAN" && h.ubah && aktif && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs underline">Catat keputusan</summary>
                            <FormAksi aksi={keputusanAksi} tombol="Simpan keputusan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-2">
                              <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="pengajuanId" value={a.id} />
                              <Pilihan label="Keputusan" name="keputusan" opsi={[["DIKABULKAN", "Dikabulkan"], ["DITOLAK", "Ditolak"]]} />
                              <Isian label="Tanggal keputusan" name="tanggalKeputusan" type="date" max={hariIni} required />
                              <Isian label="Nomor surat keputusan" name="nomorKeputusan" />
                              <Pilihan label="Surat perpanjangan (wajib bila dikabulkan)" name="dokumenId" opsi={dok(batas.find((b) => b.kode === a.kode)?.dasarJenis ?? [], t.pihakId)} />
                              <Isian label="Catatan (wajib bila ditolak)" name="catatan" />
                            </FormAksi>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {h.ubah && aktif && (
                <div className="flex flex-wrap items-start gap-3 border-t border-slate-100 pt-3">
                  {lanjutPenyidik.length > 0 && (
                    <details className="w-full sm:w-auto">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5">Tetapkan penahanan</summary>
                      <FormAksi aksi={tahapAksi} tombol="Catat penahanan" varian="sekunder" className="mt-2 grid w-full gap-2 sm:w-[32rem] sm:grid-cols-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                        <Pilihan label="Tahap" name="kode" opsi={lanjutPenyidik.map((b) => [b.kode, `${b.nama} (${b.hari} hari)`])} />
                        <Isian label="Mulai" name="mulai" type="datetime-local" required />
                        <Pilihan label="Jenis tahanan" name="jenisTahanan" opsi={OPSI_JENIS} />
                        <Isian label="Lokasi" name="lokasi" required />
                        <Pilihan label="Surat perintah penahanan" name="dokumenId" opsi={dok(lanjutPenyidik[0].dasarJenis, t.pihakId)} />
                      </FormAksi>
                    </details>
                  )}
                  {perpanjangan.length > 0 && (
                    <details className="w-full sm:w-auto">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5">Ajukan perpanjangan</summary>
                      <FormAksi aksi={ajukanAksi} tombol="Buat pengajuan" varian="sekunder" className="mt-2 grid w-full gap-2 sm:w-[32rem] sm:grid-cols-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                        <Pilihan label="Perpanjangan" name="kode" opsi={perpanjangan.map((b) => [b.kode, `${b.nama} (${b.hari} hari)`])} />
                        <Isian label="Nomor surat permintaan" name="nomorSurat" required />
                        <Isian label="Tanggal surat" name="tanggal" type="date" max={hariIni} defaultValue={hariIni} required />
                        <div className="sm:col-span-2"><Area label={`Alasan${perpanjangan[0].syaratKhusus ? ` (syarat: ${perpanjangan[0].syaratKhusus})` : ""}`} name="alasan" rows={3} required minLength={20} /></div>
                      </FormAksi>
                    </details>
                  )}
                  {perpanjangan.length > 0 && (
                    <details className="w-full sm:w-auto">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5">Catat perpanjangan langsung</summary>
                      <FormAksi aksi={tahapAksi} tombol="Catat perpanjangan" varian="sekunder" className="mt-2 grid w-full gap-2 sm:w-[32rem] sm:grid-cols-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                        <Pilihan label="Perpanjangan" name="kode" opsi={perpanjangan.map((b) => [b.kode, `${b.nama} (${b.hari} hari)`])} />
                        <Pilihan label="Surat perpanjangan" name="dokumenId" opsi={dok(perpanjangan.flatMap((b) => b.dasarJenis), t.pihakId)} />
                        {perpanjangan.some((b) => b.syaratKhusus) && <div className="sm:col-span-2"><Area label="Uraian terpenuhinya syarat (bila disyaratkan)" name="alasanSyarat" rows={2} /></div>}
                      </FormAksi>
                    </details>
                  )}
                </div>
              )}

              {h.ubah && (aktif || t.status === "HARUS_DIBEBASKAN") && (
                <div className="flex flex-wrap items-start gap-3">
                  <details className="w-full sm:w-auto">
                    <summary className={`cursor-pointer rounded-md border px-3 py-1.5 ${t.status === "HARUS_DIBEBASKAN" ? "border-red-400 bg-red-50 text-red-800" : "border-slate-300"}`}>Catat pembebasan / Tahap II</summary>
                    <FormAksi aksi={bebasAksi} tombol="Catat pembebasan" varian="sekunder" className="mt-2 grid w-full gap-2 sm:w-[32rem] sm:grid-cols-2">
                      <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                      <Pilihan label="Alasan" name="alasan" defaultValue={t.status === "HARUS_DIBEBASKAN" ? "DEMI_HUKUM" : "PENANGGUHAN"} opsi={Object.entries(ALASAN_BEBAS)} />
                      <Isian label="Waktu keluar" name="waktu" type="datetime-local" required />
                      <Pilihan label="Surat/berita acara pengeluaran" name="dokumenId" opsi={dok(["SP_KELUAR_HAN", "BA_KELUAR_HAN", "PENANGGUHAN_HAN"], t.pihakId)} />
                      <Isian label="Catatan" name="catatan" />
                    </FormAksi>
                  </details>
                  {t.status === "HARUS_DIBEBASKAN" && !abaikan && perpanjangan.length > 0 && (
                    <details className="w-full sm:w-auto">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5">Ajukan koreksi (perpanjangan terlambat dicatat)</summary>
                      <FormAksi aksi={abaikanAksi} tombol="Ajukan ke atasan" varian="sekunder" className="mt-2 grid w-full gap-2 sm:w-[32rem] sm:grid-cols-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                        <Pilihan label="Perpanjangan" name="kode" opsi={perpanjangan.map((b) => [b.kode, b.nama])} />
                        <Pilihan label="Surat perpanjangan" name="dokumenId" opsi={dok(perpanjangan.flatMap((b) => b.dasarJenis), t.pihakId)} />
                        <Isian label="Nomor surat perpanjangan" name="nomorKeputusan" required />
                        <Isian label="Tanggal surat perpanjangan" name="tanggalKeputusan" type="date" required />
                        <div className="sm:col-span-2"><Area label="Mengapa terlambat dicatat? (min. 20 karakter)" name="alasan" rows={2} required minLength={20} /></div>
                      </FormAksi>
                    </details>
                  )}
                </div>
              )}
              {abaikan && t.status === "HARUS_DIBEBASKAN" && (
                <div className="rounded-md bg-amber-50 p-3 ring-1 ring-amber-200">
                  <p>Koreksi diajukan {abaikan.olehNama}: {batas.find((b) => b.kode === abaikan.kode)?.nama}, surat {abaikan.nomorKeputusan} tanggal {fmtTanggal(new Date(abaikan.tanggalKeputusan + "T00:00:00+07:00"))}. Alasan: {abaikan.alasan}</p>
                  {h.setujui && abaikan.olehId !== p.id ? (
                    <FormAksi aksi={putuskanAbaikanAksi} tombol="Simpan keputusan" varian="sekunder" className="mt-2 grid gap-2 sm:grid-cols-[12rem_1fr]">
                      <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tahananId" value={t.id} />
                      <Pilihan label="Keputusan atasan" name="keputusan" opsi={[["tolak", "Tolak — tetap bebaskan"], ["setuju", "Setujui koreksi"]]} />
                      <Isian label="Catatan (wajib bila menolak)" name="catatan" />
                    </FormAksi>
                  ) : <p className="mt-1 text-xs text-slate-600">Menunggu persetujuan atasan.</p>}
                </div>
              )}
            </div>
          </Kartu>
        );
      })}

      {h.ubah && bebasDitahan.length > 0 && (
        <Kartu judul="Catat penangkapan / penahanan">
          <FormAksi aksi={catatAksi} tombol="Catat" className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="perkaraId" value={id} />
            <Pilihan label="Tersangka" name="pihakId" opsi={bebasDitahan.map((x) => [x.id, namaTampil(x, perkara.tempusMulai)])} />
            <Pilihan label="Tahap" name="kode" opsi={awal.map((b) => [b.kode, `${b.nama} (${b.hari} hari${b.kelompok === "ANAK" ? ", anak" : b.kelompok === "DEWASA" ? ", dewasa" : ""})`])} />
            <Isian label="Mulai" name="mulai" type="datetime-local" required />
            <Pilihan label="Jenis tahanan (penahanan)" name="jenisTahanan" opsi={[["", "—"], ...OPSI_JENIS]} />
            <Isian label="Lokasi (penahanan)" name="lokasi" />
            <Pilihan label="Dasar surat (SP Kap / SP Han)" name="dokumenId" opsi={dok(["SP_KAP", "SP_HAN"])} />
          </FormAksi>
          <p className="mt-2 text-xs text-slate-500">Unggah surat perintahnya dulu di tab Berkas. Tersangka anak (usia &lt; 18 saat ditahan) otomatis memakai batas waktu anak.</p>
        </Kartu>
      )}
      {h.ubah && tersangka.length === 0 && <p className="text-sm text-slate-500">Tambahkan tersangka di data perkara untuk mencatat penangkapan/penahanan.</p>}

      <details className="text-sm">
        <summary className="cursor-pointer text-slate-600 underline">Batas waktu yang dipakai</summary>
        <div className="mt-2">
          <Tabel kepala={["Tahap", "Batas", "Pemberi", "Kelompok", "Syarat"]}>
            {batas.map((b) => (
              <tr key={b.kode}>
                <td className="px-4 py-2">{b.nama}</td><td className="px-4 py-2">{b.hari} hari{b.jenis === "PENANGKAPAN" && " (× 24 jam)"}</td>
                <td className="px-4 py-2">{LABEL_PEMBERI[b.pemberi as keyof typeof LABEL_PEMBERI]}</td><td className="px-4 py-2">{b.kelompok.toLowerCase()}</td><td className="px-4 py-2 text-xs">{b.syaratKhusus ?? "—"}</td>
              </tr>
            ))}
          </Tabel>
          <p className="mt-1 text-xs text-slate-500">{batas[0]?.catatan}</p>
        </div>
      </details>
    </div>
  );
}
