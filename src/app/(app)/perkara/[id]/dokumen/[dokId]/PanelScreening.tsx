import Link from "next/link";
import { ArrowRight, Bot, FileSearch, Goal, ListChecks, MessageCircleQuestion, ScanText, ShieldAlert, Sparkles, UserCheck } from "lucide-react";
import type { ringkasanScreening, Kutipan } from "@/lib/otomasi/screening";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil } from "@/lib/perkara/tampil";
import { FormAksi } from "@/components/FormAksi";
import { Lencana, Peringatan } from "@/components/Ui";
import { screeningUlangAksi, terimaSaranAksi, terimaSemuaAksi, tolakSaranAksi } from "./screening-actions";
import { MuatUlang } from "./MuatUlang";

type Ringkasan = NonNullable<Awaited<ReturnType<typeof ringkasanScreening>>>;

const WARNA_TINGKAT = { TINGGI: "hijau", SEDANG: "kuning", RENDAH: "abu" } as const;
const LABEL_TINGKAT = { TINGGI: "indikasi kuat", SEDANG: "indikasi sedang", RENDAH: "indikasi lemah" } as const;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
const sisaHari = (d: Date) => Math.ceil((+d - Date.now()) / 86_400_000);

/** Sorot kata yang cocok dengan indikator unsur di dalam kutipan BAP. */
function Sorot({ k }: { k: Kutipan }) {
  const kata = k.kata.filter((x) => x.trim().length >= 3).sort((a, b) => b.length - a.length);
  if (!kata.length) return <>{k.teks}</>;
  const bagian = k.teks.split(new RegExp(`(${kata.map(esc).join("|")})`, "gi"));
  return <>{bagian.map((b, i) => (i % 2 ? <mark key={i} className="rounded bg-amber-100 px-0.5 text-amber-900">{b}</mark> : b))}</>;
}

function Tersembunyi({ perkaraId, dokumenId, saranId }: { perkaraId: string; dokumenId: string; saranId?: string }) {
  return (
    <>
      <input type="hidden" name="perkaraId" value={perkaraId} />
      <input type="hidden" name="dokumenId" value={dokumenId} />
      {saranId && <input type="hidden" name="saranId" value={saranId} />}
    </>
  );
}

function Bingkai({ children, aksi, ket }: { children: React.ReactNode; aksi?: React.ReactNode; ket?: React.ReactNode }) {
  return (
    <section className="kartu overflow-hidden" aria-labelledby="judul-screening" data-screening>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-brand-50 to-transparent px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-100 text-brand-700"><ScanText aria-hidden className="h-4 w-4" /></span>
          <div>
            <h2 id="judul-screening" className="flex items-center gap-2 text-[0.95rem] font-semibold">Screening BAP otomatis <Lencana warna="biru">saran</Lencana></h2>
            {ket && <p className="text-xs text-slate-500">{ket}</p>}
          </div>
        </div>
        {aksi}
      </div>
      <div className="space-y-5 p-5">{children}</div>
    </section>
  );
}

export function PanelScreening({ r, ubah, statusOcr, tempus }: { r: Ringkasan; ubah: boolean; statusOcr: string; tempus: Date }) {
  const { dok } = r;
  const perkaraId = dok.perkaraId;
  const dokumenId = dok.id;

  if (!r.scr) {
    if (statusOcr === "MENUNGGU" || statusOcr === "DIPROSES")
      return (
        <Bingkai ket="Berjalan otomatis setelah teks BAP selesai dibaca (OCR).">
          <MuatUlang />
          <p className="flex items-center gap-2 text-sm text-slate-600"><span className="h-2 w-2 animate-pulse rounded-full bg-brand-500" />Membaca teks BAP… hasil screening akan muncul di sini tanpa perlu memuat ulang halaman.</p>
        </Bingkai>
      );
    if (statusOcr !== "SELESAI") return null;
    return (
      <Bingkai ket="BAP ini belum di-screening (diunggah sebelum fitur aktif atau unsur pasal baru ditetapkan).">
        {ubah ? (
          <FormAksi aksi={screeningUlangAksi} tombol="Jalankan screening" varian="utamaKecil" className="space-y-2">
            <Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} />
          </FormAksi>
        ) : <p className="text-sm text-slate-500">Belum ada hasil screening.</p>}
      </Bingkai>
    );
  }

  const { scr, goal, butir } = r;
  const saran = butir.filter((b) => b.status === "SARAN" && b.arah === "MENDUKUNG" && b.tingkat !== "RENDAH");
  const lemah = butir.filter((b) => b.status === "SARAN" && b.arah === "MENDUKUNG" && b.tingkat === "RENDAH");
  const bantah = butir.filter((b) => b.status === "SARAN" && b.arah === "MEMBANTAH");
  const sumberAi = scr.statusAi === "SELESAI";
  const putus = butir.filter((b) => b.status !== "SARAN");
  const persen = (n: number) => (goal.total ? Math.round((n / goal.total) * 100) : 0);
  const jenisBeda = scr.jenisTerdeteksi && scr.jenisTerdeteksi !== dok.jenisKode;
  const pihakBeda = r.pihak && dok.pihakId && r.pihak.id !== dok.pihakId;

  return (
    <Bingkai
      ket={<>Dari teks OCR v{scr.versi.versi} · {waktu(scr.dibuatPada)} · {sumberAi ? (scr.modeAi === "SIMULASI" ? "AI mode simulasi" : `dianalisis ${scr.modelAi ?? "Claude"}${scr.disamarkan ? ", data pribadi disamarkan" : ""}`) : "kamus indikator"} · wajib dikonfirmasi penyidik</>}
      aksi={ubah && (
        <FormAksi aksi={screeningUlangAksi} tombol="Screening ulang" varian="sekunder" className="flex items-center gap-2">
          <Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} />
        </FormAksi>
      )}
    >
      {r.usang && <Peringatan>Hasil ini dari versi lama dokumen. Jalankan screening ulang untuk versi terbaru.</Peringatan>}
      {scr.statusAi === "PROSES" && (
        <div className="flex items-center gap-2.5 rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900 ring-1 ring-inset ring-brand-200/80" data-ai="proses">
          <MuatUlang />
          <Bot aria-hidden className="h-4 w-4 shrink-0 animate-pulse" />
          <span>AI (Claude) sedang menganalisis BAP{scr.disamarkan ? " — data pribadi disamarkan sebelum dikirim" : ""}. Sementara ini ditampilkan hasil kamus indikator; panel diperbarui otomatis.</span>
        </div>
      )}
      {scr.statusAi === "GAGAL" && <Peringatan warna="merah">Analisis AI gagal: {scr.catatanAi}. Ditampilkan hasil kamus indikator.{ubah && " Coba “Screening ulang” beberapa saat lagi."}</Peringatan>}
      {scr.modeAi === "AKTIF" && scr.disamarkan === false && <Peringatan warna="merah">Penyamaran data pribadi NONAKTIF (AI_PENYAMARAN=false): teks BAP dikirim apa adanya ke layanan AI.</Peringatan>}
      {scr.modeAi === "SIMULASI" && <Peringatan warna="biru">Mode simulasi AI: tidak ada data yang dikirim ke luar; hasil meniru format analisis AI. Atur <code>AI_SCREENING_MODE=AKTIF</code> untuk analisis Claude sungguhan.</Peringatan>}
      {sumberAi && scr.ringkasanAi && (
        <div className="flex gap-3 rounded-xl bg-slate-50 p-3.5" data-ai="ringkasan">
          <Bot aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <div className="text-sm"><p className="text-xs font-medium text-slate-500">Ringkasan keterangan (AI)</p><p className="mt-0.5 text-slate-700">{scr.ringkasanAi}</p></div>
        </div>
      )}

      {/* Identitas BAP */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-3 rounded-xl bg-slate-50 p-3">
          <FileSearch aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0 text-sm">
            <p className="text-xs text-slate-500">Jenis terdeteksi</p>
            <p className="font-medium">{r.jenisDok?.nama ?? "Tidak terbaca dari judul BAP"}</p>
            {jenisBeda && <p className="mt-1"><Lencana warna="kuning">berbeda dengan jenis dokumen ({dok.jenis.nama})</Lencana></p>}
          </div>
        </div>
        <div className="flex gap-3 rounded-xl bg-slate-50 p-3">
          <UserCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0 text-sm">
            <p className="text-xs text-slate-500">Terperiksa</p>
            <p className="font-medium">{r.pihak ? namaTampil(r.pihak, tempus) : scr.namaTerperiksa ?? "Tidak terbaca"}</p>
            {r.pihak ? <p className="mt-1"><Lencana warna={pihakBeda ? "kuning" : "hijau"}>{pihakBeda ? "berbeda dengan pihak dokumen" : `cocok: ${r.pihak.peran.toLowerCase()} perkara`}</Lencana></p>
              : scr.namaTerperiksa && <p className="mt-1"><Lencana warna="kuning">tidak cocok dengan pihak perkara</Lencana></p>}
          </div>
        </div>
      </div>

      {/* Dampak ke goal */}
      <div className="rounded-xl p-4 ring-1 ring-inset ring-brand-200/70" data-goal-sekarang={goal.terbukti} data-goal-sesudah={goal.sesudah}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Goal aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
            <div>
              <p className="text-sm font-semibold">Dampak ke goal perkara</p>
              <p className="text-sm text-slate-600">
                {goal.status === "P21" ? "Goal tercapai: berkas dinyatakan lengkap (P-21)." : goal.targetP21 ? <>Target P-21 sebelum <b>{fmtTanggal(goal.targetP21)}</b> ({sisaHari(goal.targetP21) < 0 ? `lewat ${-sisaHari(goal.targetP21)} hari` : `H-${sisaHari(goal.targetP21)}`})</> : "Target P-21 belum ditetapkan."}
                {" "}Syarat: setiap unsur didukung ≥ 2 alat bukti.
              </p>
            </div>
          </div>
          <p className="text-right">
            <span className="block text-xs text-slate-500">Unsur terbukti</span>
            <span className="text-2xl font-semibold tabular-nums tracking-tight">{goal.terbukti}/{goal.total}</span>
            {goal.sesudah > goal.terbukti && <span className="ml-2 text-lg font-semibold tabular-nums text-emerald-600">→ {goal.sesudah}/{goal.total}</span>}
          </p>
        </div>
        <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Unsur terbukti ${goal.terbukti} dari ${goal.total}; ${goal.sesudah} bila saran diterima`}>
          <div className="h-2 bg-emerald-500" style={{ width: `${persen(goal.terbukti)}%` }} />
          <div className="h-2 bg-emerald-300 [background-image:repeating-linear-gradient(45deg,transparent,transparent_4px,rgb(255_255_255/0.45)_4px,rgb(255_255_255/0.45)_8px)]" style={{ width: `${persen(goal.sesudah) - persen(goal.terbukti)}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {goal.sesudah > goal.terbukti ? `Bila saran diterima, BAP ini menjadikan ${goal.sesudah - goal.terbukti} unsur lagi terbukti.` : saran.length ? "Saran menambah alat bukti, tetapi belum ada unsur yang langsung menjadi terbukti." : "BAP ini tidak menambah unsur terbukti."}
          {r.kurang.length > 0 && ` Masih ${r.kurang.length} unsur kurang bukti dan tidak dibahas BAP ini.`}
        </p>
      </div>

      {/* Saran per unsur */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles aria-hidden className="h-4 w-4 text-brand-600" />Unsur yang tampak didukung ({saran.length})</h3>
          {ubah && saran.length > 1 && (
            <FormAksi aksi={terimaSemuaAksi} tombol={`Terima semua (${saran.length})`} varian="utamaKecil" className="flex items-center gap-2" konfirmasi={`Tautkan BAP ini ke ${saran.length} unsur di matriks?`}>
              <Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} />
            </FormAksi>
          )}
        </div>
        {saran.length === 0 && <p className="text-sm text-slate-500">Tidak ada unsur yang tampak didukung secara kuat oleh BAP ini{lemah.length ? " — lihat indikasi lemah di bawah" : ""}.</p>}
        <ul className="space-y-3">
          {saran.map((b) => (
            <li key={b.id} className="rounded-xl p-4 ring-1 ring-slate-200" data-saran={b.unsurId} data-tingkat={b.tingkat}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">{b.pasal}</p>
                  <p className="font-medium">{b.unsurTeks}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {b.sumber !== "KAMUS" && <Lencana warna="biru">{b.sumber === "AI" ? "AI" : "simulasi"}</Lencana>}
                  <Lencana warna={WARNA_TINGKAT[b.tingkat as keyof typeof WARNA_TINGKAT]}>{LABEL_TINGKAT[b.tingkat as keyof typeof LABEL_TINGKAT]}</Lencana>
                  <Lencana warna={b.jadiTerbukti ? "hijau" : "abu"}>alat bukti {b.sebelum} → {b.sesudah}{b.jadiTerbukti ? " · jadi terbukti" : b.sebelum >= 2 ? " · sudah terbukti" : ""}</Lencana>
                </div>
              </div>
              {b.alasan && <p className="mt-2 text-sm text-slate-600"><span className="font-medium text-slate-700">Alasan: </span>{b.alasan}</p>}
              <div className="mt-3 space-y-2">
                {b.kutipan.map((k, i) => (
                  <blockquote key={i} className="border-l-2 border-brand-300 pl-3 text-sm text-slate-700">
                    “<Sorot k={k} />”{k.halaman && <span className="ml-1.5 whitespace-nowrap text-xs text-slate-400">hlm {k.halaman}</span>}
                  </blockquote>
                ))}
              </div>
              {ubah && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <FormAksi aksi={terimaSaranAksi} tombol="Terima & tautkan ke matriks" varian="utamaKecil" className="flex items-center gap-2">
                    <Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} saranId={b.id} />
                  </FormAksi>
                  <FormAksi aksi={tolakSaranAksi} tombol="Tolak" varian="sekunder" className="flex items-center gap-2">
                    <Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} saranId={b.id} />
                  </FormAksi>
                </div>
              )}
            </li>
          ))}
        </ul>

        {bantah.length > 0 && (
          <div className="space-y-2 rounded-xl bg-red-50/60 p-4 ring-1 ring-inset ring-red-200/80" data-bantah>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-red-800"><ShieldAlert aria-hidden className="h-4 w-4" />Keterangan yang membantah unsur ({bantah.length})</h3>
            <p className="text-xs text-red-800/80">Perlu diklarifikasi atau dibandingkan dengan alat bukti lain. Tidak bisa ditautkan sebagai alat bukti pendukung.</p>
            <ul className="space-y-3">
              {bantah.map((b) => (
                <li key={b.id} className="text-sm">
                  <p className="font-medium">{b.unsurTeks} <span className="text-xs font-normal text-slate-500">· {b.pasal}</span></p>
                  {b.alasan && <p className="text-slate-700">{b.alasan}</p>}
                  {b.kutipan.map((k, i) => <blockquote key={i} className="mt-1 border-l-2 border-red-300 pl-3 text-slate-700">“{k.teks}”{k.halaman && <span className="ml-1.5 text-xs text-slate-400">hlm {k.halaman}</span>}</blockquote>)}
                  {ubah && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Link href={`/perkara/${perkaraId}/rtls?unsur=${b.unsurId}`} className="tombol tombol-sekunder px-3 py-1.5 text-sm">Buat tindakan klarifikasi</Link>
                      <FormAksi aksi={tolakSaranAksi} tombol="Tandai sudah ditinjau" varian="sekunder" className="flex items-center gap-2"><Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} saranId={b.id} /></FormAksi>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {lemah.length > 0 && (
          <details className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <summary className="font-medium text-slate-700">Indikasi lemah ({lemah.length}) — periksa manual</summary>
            <ul className="mt-2 space-y-2">
              {lemah.map((b) => (
                <li key={b.id}>
                  <p className="font-medium">{b.unsurTeks} <span className="text-xs font-normal text-slate-500">· {b.pasal}</span></p>
                  {b.kutipan[0] && <p className="text-xs text-slate-600">“<Sorot k={b.kutipan[0]} />”{b.kutipan[0].halaman && ` · hlm ${b.kutipan[0].halaman}`}</p>}
                  {ubah && (
                    <div className="mt-1 flex gap-2">
                      <FormAksi aksi={terimaSaranAksi} tombol="Terima" varian="sekunder" className="flex items-center gap-2"><Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} saranId={b.id} /></FormAksi>
                      <FormAksi aksi={tolakSaranAksi} tombol="Tolak" varian="sekunder" className="flex items-center gap-2"><Tersembunyi perkaraId={perkaraId} dokumenId={dokumenId} saranId={b.id} /></FormAksi>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {/* Kekurangan menuju goal */}
      {r.kurang.length > 0 && goal.status !== "P21" && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><ListChecks aria-hidden className="h-4 w-4 text-amber-600" />Masih kurang untuk goal ({r.kurang.length})</h3>
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {r.kurang.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{u.teks}</span> <span className="text-xs text-slate-500">· {u.pasal}</span>
                  {u.pertanyaan.length > 0 && (
                    <span className="mt-1.5 block space-y-1">
                      {u.pertanyaan.map((q, i) => <span key={i} className="flex gap-1.5 text-xs text-slate-600"><MessageCircleQuestion aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-500" />{q}</span>)}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <Lencana warna="merah">perlu {u.kurang} alat bukti lagi</Lencana>
                  {ubah && <Link href={`/perkara/${perkaraId}/rtls?unsur=${u.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-900">Buat tindakan RTLS <ArrowRight aria-hidden className="h-3 w-3" /></Link>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {putus.length > 0 && (
        <details className="text-sm">
          <summary className="text-slate-600">Sudah diputuskan ({putus.length})</summary>
          <ul className="mt-2 space-y-1">
            {putus.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <Lencana warna={b.status === "DITERIMA" ? "hijau" : "abu"}>{b.status === "DITERIMA" ? "diterima" : "ditolak"}</Lencana>
                <span>{b.unsurTeks}</span>
                {b.diputuskanPada && <span className="text-xs text-slate-500">{waktu(b.diputuskanPada)}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Tautan yang sudah diterima dikelola di <Link className="underline" href={`/perkara/${perkaraId}/kelengkapan`}>matriks unsur</Link>.</p>
        </details>
      )}
    </Bingkai>
  );
}
