import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, konfigurasiUntukRoom, wherePerkara } from "@/lib/akses";
import { peranDenganHak } from "@/lib/matriks-akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { hitungMatriks } from "@/lib/berkas/matriks";
import { bolehSetujui, daftarTindakan, isoTanggal, LABEL_STATUS, LABEL_SUMBER, ringkasRtls, sisaHari } from "@/lib/rtls/layanan";
import { Area, Centang, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { tahananKritis } from "@/lib/tahanan/layanan";
import { saranRtls } from "@/lib/otomasi/saran";
import { ajukanSaranAksi } from "../otomasi-actions";
import { buktiAksi, putuskanAksi, simpanTindakanAksi, statusAksi, targetAksi, tenggatAksi } from "./actions";

const WARNA_STATUS = { BELUM_MULAI: "abu", BERJALAN: "biru", TERHAMBAT: "merah", SELESAI: "hijau" } as const;
const WARNA_SETUJU = { MENUNGGU: ["kuning", "menunggu persetujuan"], DISETUJUI: ["hijau", "disetujui"], DITOLAK: ["merah", "ditolak"] } as const;

function teksSisa(s: number) {
  if (s < 0) return [`lewat ${-s} hari`, "merah"] as const;
  if (s === 0) return ["hari ini", "merah"] as const;
  if (s <= 3) return [`H-${s}`, "merah"] as const;
  if (s <= 7) return [`H-${s}`, "kuning"] as const;
  return [`${s} hari lagi`, "abu"] as const;
}

export default async function HalamanRtls({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ unsur?: string; ubah?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const p = await bukaHalaman(`/perkara/${id}/rtls`, peranDenganHak("RTLS", "L"));
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] }, include: { unit: true } });
  if (!perkara) notFound();

  const [tindakan, matriks, ubah, setujui, dokumen, anggota, konfig] = await Promise.all([
    daftarTindakan(id),
    hitungMatriks(id),
    bolehUbahPerkara(p, perkara),
    bolehSetujui(p, id),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, orderBy: [{ jenisKode: "asc" }, { judul: "asc" }] }),
    perkara.unitId ? db.pengguna.findMany({ where: { roomId: perkara.unitId, aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } }, orderBy: { nama: "asc" } }) : [],
    perkara.unit ? konfigurasiUntukRoom(perkara.unit) : null,
  ]);
  const r = ringkasRtls(tindakan);
  const menunggu = tindakan.filter((t) => t.persetujuan === "MENUNGGU" && t.dibuatOlehId !== p.id);
  const opsiDok: [string, string][] = [["", "— pilih dokumen —"], ...dokumen.map((d) => [d.id, d.judul] as [string, string])];
  const hariStandar = konfig?.konfig.tenggatRtlsHari ?? 14;
  // Tenggat dihitung mundur dari goal perkara dan batas penahanan (PRD Fitur 3)
  const tahanan = (await tahananKritis([id])).filter((x) => x.berakhir);
  const batasTahanan = tahanan.filter((x) => !x.habis).map((x) => x.berakhir!).sort((a, b) => +a - +b)[0];
  let tenggatAwal = new Date(Date.now() + hariStandar * 86_400_000);
  if (perkara.targetP21 && tenggatAwal > perkara.targetP21) tenggatAwal = perkara.targetP21;
  if (batasTahanan && tenggatAwal > batasTahanan) tenggatAwal = batasTahanan;
  const diubah = q.ubah ? tindakan.find((t) => t.id === q.ubah && t.persetujuan !== "DISETUJUI" && t.sumber !== "P19") : undefined;
  const unsurAwal = new Set(diubah ? diubah.unsur.map((u) => u.unsurId) : q.unsur ? [q.unsur] : []);
  const hariIni = isoTanggal(new Date());

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Rencana Tindak Lanjut Sidik (RTLS)</h1>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Kartu judul="Goal perkara">
          {perkara.targetP21 ? (
            <p className="text-sm">P-21 sebelum <b>{fmtTanggal(perkara.targetP21)}</b> <Lencana warna={teksSisa(sisaHari(perkara.targetP21))[1]}>{teksSisa(sisaHari(perkara.targetP21))[0]}</Lencana></p>
          ) : <p className="text-sm text-slate-500">Belum ditetapkan.</p>}
          {perkara.status === "P21" && <p className="mt-1 text-sm text-green-700">Tercapai: berkas dinyatakan lengkap (P-21).</p>}
          {(ubah || setujui) && perkara.status !== "P21" && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer underline">{perkara.targetP21 ? "Ubah target" : "Tetapkan target"}</summary>
              <FormAksi aksi={targetAksi} tombol="Simpan" varian="sekunder" className="mt-2 space-y-2">
                <input type="hidden" name="perkaraId" value={id} />
                <Isian label="Target P-21" name="tanggal" type="date" min={hariIni} defaultValue={perkara.targetP21 ? isoTanggal(perkara.targetP21) : ""} required />
                {perkara.targetP21 && <Isian label="Alasan perubahan" name="alasan" required minLength={10} />}
              </FormAksi>
            </details>
          )}
        </Kartu>
        <Kartu judul="Goal per unsur">
          <p className="text-sm"><b>{matriks.terbukti}</b> dari {matriks.total} unsur terbukti (≥ 2 alat bukti)</p>
          <div className="mt-2 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-green-600" style={{ width: `${matriks.total ? (matriks.terbukti / matriks.total) * 100 : 0}%` }} /></div>
          <Link className="mt-2 inline-block text-sm underline" href={`/perkara/${id}/kelengkapan#matriks`}>Buka matriks unsur</Link>
        </Kartu>
        <Kartu judul="Progres tindakan">
          <p className="text-sm"><b>{r.persen}%</b> selesai ({r.selesai}/{r.total} tindakan aktif)</p>
          <div className="mt-2 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-blue-600" style={{ width: `${r.persen}%` }} /></div>
          <p className="mt-2 flex flex-wrap gap-1">
            {r.lewat > 0 && <Lencana warna="merah">{r.lewat} lewat tenggat</Lencana>}
            {r.dekat > 0 && <Lencana warna="kuning">{r.dekat} ≤ H-3</Lencana>}
            {r.menunggu > 0 && <Lencana warna="kuning">{r.menunggu} menunggu persetujuan</Lencana>}
          </p>
        </Kartu>
      </div>

      {tahanan.length > 0 && (
        <Peringatan warna={tahanan.some((x) => x.habis || x.sisaHari <= 3) ? "merah" : "kuning"}>
          {tahanan.map((x) => (x.habis ? `Tahanan T-${x.nomor} harus dibebaskan demi hukum. ` : `Masa tahanan T-${x.nomor} berakhir ${fmtTanggal(x.berakhir!)} (${x.sisaHari === 0 ? "hari ini" : `H-${x.sisaHari}`}). `))}
          Tenggat tindakan sebaiknya sebelum masa tahanan berakhir. <Link className="underline" href={`/perkara/${id}/tahanan`}>Lihat tahanan</Link>
        </Peringatan>
      )}

      {ubah && (await saranRtls(id)).length > 0 && (
        <Kartu judul={<>Saran tindakan dari sistem <Lencana warna="kuning">saran</Lencana></>} aksi={<Link className="text-sm underline" href={`/perkara/${id}/rtls/gelar`}>RTLS massal dari notulen gelar</Link>}>
          <ul className="space-y-2 text-sm">
            {(await saranRtls(id)).map((s) => (
              <li key={s.kode} className="flex flex-wrap items-start justify-between gap-2 rounded-md p-2 ring-1 ring-slate-200">
                <span className="min-w-0 flex-1">{s.tindakan}<span className="block text-xs text-slate-500">{s.alasan}</span></span>
                <FormAksi aksi={ajukanSaranAksi} tombol="Ajukan" varian="sekunder" className=""><input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="kode" value={s.kode} /></FormAksi>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Saran tidak menggantikan keputusan penyidik; tindakan yang diajukan tetap menunggu persetujuan atasan.</p>
        </Kartu>
      )}
      {ubah && <p className="text-sm"><Link className="underline" href={`/perkara/${id}/rtls/gelar`}>+ Buat RTLS massal dari notulen gelar perkara</Link></p>}

      {setujui && menunggu.length > 0 && (
        <Kartu judul="Menunggu persetujuan Anda">
          <FormAksi aksi={putuskanAksi} tombol="Simpan keputusan" varian="sekunder" className="space-y-3">
            <input type="hidden" name="perkaraId" value={id} />
            <div className="space-y-1">
              {menunggu.map((t) => <Centang key={t.id} name="ids" value={t.id} defaultChecked label={`#${t.nomor} — ${t.tindakan} (PJ ${t.pj.nama}, tenggat ${fmtTanggal(t.tenggat)})`} />)}
            </div>
            <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
              <Pilihan label="Keputusan" name="keputusan" opsi={[["setuju", "Setujui"], ["tolak", "Tolak"]]} />
              <Isian label="Catatan (wajib bila menolak)" name="catatan" />
            </div>
          </FormAksi>
        </Kartu>
      )}

      {ubah && (
        <Kartu judul={diubah ? `Ubah tindakan #${diubah.nomor}` : "Tambah tindakan"}>
          <FormAksi key={diubah?.id ?? "baru"} aksi={simpanTindakanAksi} tombol={diubah ? "Simpan & ajukan ulang" : "Ajukan tindakan"} className="space-y-3">
            <input type="hidden" name="perkaraId" value={id} />
            {diubah && <input type="hidden" name="tindakanId" value={diubah.id} />}
            <Area label="Tindakan (langkah konkret)" name="tindakan" rows={2} required minLength={10} defaultValue={diubah?.tindakan ?? ""} placeholder="mis. Periksa saksi Budi sebagai saksi fakta transfer dana" />
            <div className="grid gap-3 sm:grid-cols-3">
              <Pilihan label="Sumber kebutuhan" name="sumber" defaultValue={diubah?.sumber ?? (q.unsur ? "MATRIKS_UNSUR" : "MATRIKS_UNSUR")} opsi={Object.entries(LABEL_SUMBER).filter(([k]) => k !== "P19")} />
              <Pilihan label="Penanggung jawab" name="pjId" defaultValue={diubah?.pjId ?? p.id} opsi={anggota.map((a) => [a.id, a.nama])} />
              <Isian label={`Tenggat (standar room ${hariStandar} hari)`} name="tenggat" type="date" min={hariIni} max={perkara.targetP21 ? isoTanggal(perkara.targetP21) : undefined} defaultValue={isoTanggal(diubah?.tenggat ?? tenggatAwal)} required />
            </div>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">Unsur yang ditargetkan</legend>
              <div className="space-y-2">
                {matriks.pasal.map((ps) => (
                  <div key={ps.label}>
                    <p className="text-xs font-semibold text-slate-500">{ps.label}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {ps.unsur.map((u) => <Centang key={u.id} name="unsurIds" value={u.id} defaultChecked={unsurAwal.has(u.id)} label={`${u.teks}${u.jumlah < 2 ? ` (${u.jumlah}/2)` : ""}`} />)}
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>
          </FormAksi>
        </Kartu>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Tindakan</h2>
        {tindakan.length === 0 && <p className="text-sm text-slate-500">Belum ada tindakan RTLS.</p>}
        {tindakan.map((t) => {
          const [ws, ks] = WARNA_SETUJU[t.persetujuan];
          const sisa = sisaHari(t.tenggat);
          const [tks, wks] = teksSisa(sisa);
          const aktif = t.persetujuan === "DISETUJUI";
          return (
            <article key={t.id} className="space-y-2 rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium">#{t.nomor} — {t.tindakan}</p>
                <div className="flex flex-wrap gap-1">
                  <Lencana warna={ws}>{ks}</Lencana>
                  {aktif && <Lencana warna={WARNA_STATUS[t.status]}>{LABEL_STATUS[t.status]}</Lencana>}
                </div>
              </div>
              <p className="text-xs text-slate-600">
                {LABEL_SUMBER[t.sumber]} · PJ {t.pj.pangkat ? `${t.pj.pangkat} ` : ""}{t.pj.nama} · tenggat {fmtTanggal(t.tenggat)}{" "}
                {t.status !== "SELESAI" && <Lencana warna={wks}>{tks}</Lencana>}
                {t.selesaiPada && ` · selesai ${fmtTanggal(t.selesaiPada)}`}
              </p>
              {t.unsur.length > 0 && <p className="flex flex-wrap gap-1 text-xs">{t.unsur.map((u) => <span key={u.unsurId} className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-900">{u.unsur.teks}</span>)}</p>}
              {t.catatanPersetujuan && <p className="text-xs text-slate-600">Catatan atasan: {t.catatanPersetujuan}</p>}
              {t.catatanStatus && <p className={`text-xs ${t.status === "TERHAMBAT" ? "text-red-800" : "text-slate-600"}`}>Catatan: {t.catatanStatus}</p>}
              <div className="text-xs">
                <span className="text-slate-500">Bukti selesai: </span>
                {t.bukti.length ? t.bukti.map((b, i) => (
                  <span key={b.dokumenId} className={b.dokumen.status === "DIHAPUS" ? "text-slate-400 line-through" : ""}>
                    {i > 0 && ", "}<Link className="underline" href={`/perkara/${id}/dokumen/${b.dokumenId}`}>{b.dokumen.judul}</Link>
                  </span>
                )) : <span className="text-slate-400">belum ada</span>}
              </div>
              {t.riwayatTenggat.length > 0 && (
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer">Riwayat tenggat ({t.riwayatTenggat.length})</summary>
                  <ul className="mt-1 list-disc pl-5">{t.riwayatTenggat.map((h) => <li key={h.id}>{fmtTanggal(h.dari)} → {fmtTanggal(h.ke)}: {h.alasan}</li>)}</ul>
                </details>
              )}
              {!aktif && ubah && t.sumber !== "P19" && <Link href={`/perkara/${id}/rtls?ubah=${t.id}`} className="inline-block rounded-md border border-slate-300 px-2 py-1 text-xs">Ubah{t.persetujuan === "DITOLAK" ? " & ajukan ulang" : ""}</Link>}
              {!aktif && <Peringatan warna="kuning">RTLS belum aktif sebelum disetujui atasan.</Peringatan>}
              {aktif && t.status !== "SELESAI" && (ubah || setujui) && (
                <div className="flex flex-wrap items-start gap-3 border-t border-slate-100 pt-2">
                  {ubah && (
                    <details className="text-xs">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-2 py-1">Ubah status</summary>
                      <FormAksi aksi={statusAksi} tombol="Simpan status" varian="sekunder" className="mt-2 w-72 space-y-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tindakanId" value={t.id} />
                        <Pilihan label="Status" name="status" defaultValue={t.status} opsi={Object.entries(LABEL_STATUS)} />
                        <Isian label="Catatan (wajib bila terhambat)" name="catatan" />
                      </FormAksi>
                    </details>
                  )}
                  {ubah && (
                    <details className="text-xs">
                      <summary className="cursor-pointer rounded-md border border-slate-300 px-2 py-1">Bukti</summary>
                      <FormAksi aksi={buktiAksi} tombol="Tautkan bukti" varian="sekunder" className="mt-2 w-72 space-y-2">
                        <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tindakanId" value={t.id} />
                        <Pilihan label="Dokumen di berkas" name="dokumenId" opsi={opsiDok} />
                      </FormAksi>
                      <p className="mt-1 text-slate-500">Unggah dokumennya dulu di tab <Link className="underline" href={`/perkara/${id}/berkas`}>Berkas</Link>.</p>
                    </details>
                  )}
                  <details className="text-xs">
                    <summary className="cursor-pointer rounded-md border border-slate-300 px-2 py-1">Ubah tenggat</summary>
                    <FormAksi aksi={tenggatAksi} tombol="Ubah tenggat" varian="sekunder" className="mt-2 w-72 space-y-2">
                      <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="tindakanId" value={t.id} />
                      <Isian label="Tenggat baru" name="tenggat" type="date" min={hariIni} defaultValue={isoTanggal(t.tenggat)} required />
                      <Isian label="Alasan (wajib, tercatat)" name="alasan" required minLength={10} />
                    </FormAksi>
                  </details>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
