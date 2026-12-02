/**
 * Uji fase 12: otomasi — K-02 kontradiksi (→ tanda bertentangan + RTLS klarifikasi), R-01 saran RTLS,
 * R-06 RTLS massal dari notulen gelar, B-09 draf resume (wajib ditinjau sebelum final). Semua saran berlabel "saran".
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { simpanEntri } from "../src/lib/kronologis/layanan";
import { jaccard, uraiNotulen } from "../src/lib/otomasi/teks";
import { bandingkan, putuskanKontradiksi } from "../src/lib/otomasi/kontradiksi";
import { ajukanSaran, rtlsDariGelar, saranRtls } from "../src/lib/otomasi/saran";
import { finalkanResume, PENANDA_DRAF, simpanDraf, susunDrafResume } from "../src/lib/otomasi/resume";
import { isoTanggal } from "../src/lib/rtls/layanan";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try {
    await fn();
    lulus++;
    console.log(`✓ ${nama}`);
  } catch (e) {
    console.log(`✗ ${nama}\n   ${(e as Error).stack?.split("\n").slice(0, 4).join("\n   ")}`);
    process.exitCode = 1;
  }
}
const tolak = async (fn: () => Promise<unknown>, pola: RegExp) => assert.rejects(fn, (e: Error) => { assert.match(e.message, pola); return true; });
const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
const hari = (n: number) => isoTanggal(new Date(Date.now() + n * 86_400_000));

async function main() {
  const [penyidik, penyidik2, kanit] = await Promise.all(["penyidik", "penyidik2", "kanit"].map(pengguna));
  const p102 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/102/" } }, include: { pihak: true } });
  const id = p102.id;
  const pihak = p102.pihak[0];
  const unsur = (await db.perkaraPasal.findFirstOrThrow({ where: { perkaraId: id }, include: { pasalVersi: { include: { unsur: { orderBy: { urutan: "asc" } } } } } })).pasalVersi.unsur;
  const bap = async (judul: string) => (await unggahDokumen(penyidik2, id, { jenisKode: "BAP_SAKSI", judul, tanggalDokumen: hari(0), pihakId: pihak.id }, { nama: "b.txt", isi: Buffer.from(judul) })).dokumenId;
  const [bapA, bapB, bapC] = [await bap("BAP Saksi Admin TI"), await bap("BAP Saksi Kepala Cabang"), await bap("BAP Saksi Satpam")];
  const entri = (waktu: string, sumber: string, perbuatan = "Pelaku login ke server core banking memakai kredensial pegawai yang diretas", tempat = "Kantor pusat Bank Daerah, Jakarta", perkiraan = false) =>
    ({ jalur: "PERISTIWA", waktuMulai: waktu, perkiraan, tempat, perbuatan, pihakIds: [pihak.id], unsurIds: [unsur[0].id], sumber: [{ dokumenId: sumber }] });

  await uji("utilitas: kemiripan teks & uraian notulen gelar (PJ, tenggat, hari)", async () => {
    assert.ok(jaccard("Pelaku login ke server core banking", "pelaku melakukan login server core banking") > 0.5);
    assert.ok(jaccard("Pelaku login ke server", "Korban mentransfer uang ke rekening") < 0.2);
    const b = uraiNotulen("Notulen gelar 2 Des\n1. Periksa saksi admin TI ulang PJ: Budi tenggat 20/12/2026\n2) Minta data log server ke bank (7 hari)\n- Sita laptop pegawai yang kredensialnya dipakai");
    assert.equal(b.length, 3);
    assert.deepEqual(b[0], { teks: "Periksa saksi admin TI ulang", pj: "Budi", hari: null, tanggal: "2026-12-20" });
    assert.equal(b[1].hari, 7);
    assert.match(b[1].teks, /^Minta data log server ke bank$/);
  });

  await uji("K-02 aturan: peristiwa sama (unsur+pihak+uraian mirip, sumber beda) → waktu/tempat; toleransi perkiraan; rentang bersinggungan", async () => {
    const e = (id: string, mulai: string, dok: string, o: { selesai?: string; perkiraan?: boolean; tempat?: string; perbuatan?: string } = {}) => ({
      id, waktuMulai: new Date(mulai + ":00+07:00"), waktuSelesai: o.selesai ? new Date(o.selesai + ":00+07:00") : null, perkiraan: o.perkiraan ?? false, tempat: o.tempat ?? "Kantor pusat Bank Daerah",
      perbuatan: o.perbuatan ?? "Pelaku login server core banking memakai kredensial pegawai", pihak: [{ pihakId: "x" }], unsur: [{ unsurId: "u" }], sumber: [{ dokumenId: dok, dokumen: { status: "AKTIF", judul: dok } }],
    });
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:30", "A"), e("b", "2026-09-15T07:30", "B")).map((x) => x.jenis), ["WAKTU"]);
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:30", "A"), e("b", "2026-09-15T05:30", "B", { perkiraan: true })), [], "dalam toleransi perkiraan 6 jam");
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:00", "A", { selesai: "2026-09-15T09:00" }), e("b", "2026-09-15T08:00", "B")), [], "rentang bersinggungan");
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:30", "A"), e("b", "2026-09-15T07:30", "A")), [], "sumber sama → bukan kontradiksi antar-BAP");
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:30", "A"), e("b", "2026-09-15T02:45", "B", { tempat: "Rumah tersangka di Bekasi" })).map((x) => x.jenis), ["TEMPAT"]);
    assert.deepEqual(bandingkan(e("a", "2026-09-15T02:30", "A"), e("b", "2026-09-20T02:30", "B", { perbuatan: "Korban melapor ke kantor polisi" })), [], "peristiwa berbeda");
  });

  let eA = "", eB = "";
  await uji("K-02: dua BAP berbeda waktu → kedua entri bertentangan + RTLS klarifikasi berlabel saran (menunggu persetujuan)", async () => {
    eA = (await simpanEntri(penyidik2, id, entri("2026-09-15T02:30", bapA))).entriId;
    const r = await simpanEntri(penyidik2, id, entri("2026-09-15T08:00", bapB, "Pelaku melakukan login ke server core banking dengan kredensial pegawai yang diretas"));
    eB = r.entriId;
    assert.equal(r.kontradiksiBaru, 1);
    assert.equal(r.keyakinan, "BERTENTANGAN");
    assert.equal((await db.entriKronologis.findUniqueOrThrow({ where: { id: eA } })).keyakinan, "BERTENTANGAN");
    const k = await db.kontradiksi.findFirstOrThrow({ where: { perkaraId: id, jenis: "WAKTU" } });
    const t = await db.tindakanRtls.findUniqueOrThrow({ where: { id: k.tindakanRtlsId! } });
    assert.equal(t.sumber, "KONTRADIKSI_KRONOLOGIS");
    assert.equal(t.persetujuan, "MENUNGGU");
    assert.match(t.tindakan, /^\[Saran sistem\] Klarifikasi perbedaan waktu/);
    assert.equal(await db.auditLog.count({ where: { aksi: "KONTRADIKSI_TERDETEKSI", objekId: id } }), 1);
  });

  await uji("K-02: entri diperbaiki → kontradiksi selesai otomatis, tanda bertentangan dilepas", async () => {
    await simpanEntri(penyidik2, id, entri("2026-09-15T03:00", bapB, "Pelaku melakukan login ke server core banking dengan kredensial pegawai yang diretas"), eB);
    const k = await db.kontradiksi.findFirstOrThrow({ where: { perkaraId: id, jenis: "WAKTU" } });
    assert.equal(k.status, "DISELESAIKAN");
    for (const e of [eA, eB]) assert.equal((await db.entriKronologis.findUniqueOrThrow({ where: { id: e } })).keyakinan, "SATU_SUMBER");
  });

  await uji("K-02: kontradiksi tempat diputuskan 'bukan kontradiksi' oleh penyidik unit (beralasan)", async () => {
    const r = await simpanEntri(penyidik2, id, entri("2026-09-15T02:40", bapC, "Pelaku login ke server core banking memakai kredensial pegawai", "Warnet di Bekasi Timur"));
    assert.equal(r.kontradiksiBaru, 2, "berbeda tempat dengan dua entri lain");
    const k = await db.kontradiksi.findMany({ where: { perkaraId: id, jenis: "TEMPAT", status: "TERBUKA" } });
    await tolak(() => putuskanKontradiksi(penyidik, k[0].id, "BUKAN_KONTRADIKSI", "Login jarak jauh dari warnet"), /tidak berwenang/);
    await tolak(() => putuskanKontradiksi(penyidik2, k[0].id, "BUKAN_KONTRADIKSI", "pendek"), /min. 10/);
    for (const x of k) await putuskanKontradiksi(penyidik2, x.id, "BUKAN_KONTRADIKSI", "Login dilakukan jarak jauh dari warnet ke server di kantor pusat");
    assert.equal((await db.entriKronologis.findUniqueOrThrow({ where: { id: r.entriId } })).ditandaiBertentangan, false);
  });

  await uji("R-01: saran RTLS dari unsur kurang bukti & entri tanpa sumber; diajukan → menunggu persetujuan; saran hilang setelah ditangani", async () => {
    await simpanEntri(penyidik2, id, { jalur: "PERISTIWA", waktuMulai: "2026-09-16T10:00", tempat: "Kantor cabang", perbuatan: "Pegawai menerima email phishing yang mencuri kredensial", pihakIds: [pihak.id], unsurIds: [unsur[1]?.id ?? unsur[0].id], sumber: [] });
    const s = await saranRtls(id);
    assert.ok(s.length >= 2);
    assert.ok(s.every((x) => x.tindakan.startsWith("[Saran sistem]")));
    const su = s.find((x) => x.kode.startsWith("unsur:"))!;
    assert.ok(!s.some((x) => x.kode === `unsur:${unsur[0].id}`), "unsur yang sudah ditangani tindakan klarifikasi tidak disarankan lagi");
    assert.match(su.tindakan, /Periksa saksi|Minta keterangan Ahli|Cari alat bukti/);
    assert.ok(s.some((x) => x.kode.startsWith("entri:")));
    await tolak(() => ajukanSaran(penyidik, id, su.kode), /tidak berwenang/);
    const t = await ajukanSaran(penyidik2, id, su.kode);
    assert.equal(t.persetujuan, "MENUNGGU");
    assert.ok(!(await saranRtls(id)).some((x) => x.kode === su.kode));
    await tolak(() => ajukanSaran(penyidik2, id, su.kode), /tidak berlaku/);
  });

  await uji("R-06: RTLS massal dari notulen gelar — divalidasi semua dulu (tidak ada yang tercipta sebagian)", async () => {
    const sebelum = await db.tindakanRtls.count({ where: { perkaraId: id, sumber: "GELAR" } });
    await tolak(() => rtlsDariGelar(penyidik2, id, { butir: [{ teks: "Periksa saksi admin TI ulang", pjId: penyidik2.id, tenggat: hari(5) }, { teks: "Sita laptop pegawai terkait", pjId: kanit.id, tenggat: hari(5) }] }), /Arahan 2: PJ/);
    assert.equal(await db.tindakanRtls.count({ where: { perkaraId: id, sumber: "GELAR" } }), sebelum);
    const r = await rtlsDariGelar(penyidik2, id, { butir: uraiNotulen("1. Periksa saksi admin TI ulang\n2. Minta data log server ke bank (7 hari)").map((b) => ({ teks: b.teks, pjId: penyidik2.id, tenggat: b.hari ? hari(b.hari) : hari(10) })) });
    assert.equal(r.length, 2);
    assert.ok(r.every((t) => t.sumber === "GELAR" && t.persetujuan === "MENUNGGU"));
    assert.equal(await db.auditLog.count({ where: { aksi: "RTLS_MASSAL_DARI_GELAR", objekId: id } }), 1);
  });

  await uji("B-09: draf resume otomatis dari matriks — tidak bisa difinalkan sebelum ditinjau; final → PDF di berkas", async () => {
    const teks = await susunDrafResume(id);
    assert.ok(teks.includes(PENANDA_DRAF));
    assert.match(teks, /II\. PEMBAHASAN/);
    assert.match(teks, /Unsur ".+": (TERPENUHI|BELUM TERBUKTI)/);
    const d1 = await simpanDraf(penyidik2, id, null);
    assert.equal(d1.otomatis, true);
    await tolak(() => finalkanResume(penyidik2, d1.id), /harus ditinjau/);
    const d2 = await simpanDraf(penyidik2, id, d1.isi);
    await tolak(() => finalkanResume(penyidik2, d2.id), /penanda draf/);
    const bersih = d1.isi.replace(`RESUME — ${PENANDA_DRAF}`, "RESUME PENYIDIK").replaceAll("Analisis penyidik: [lengkapi uraian bagaimana fakta memenuhi unsur ini]", "Analisis penyidik: unsur terpenuhi berdasarkan keterangan saksi dan log server.").replace(/\[Penyidik menyimpulkan[^\]]*\]/, "Perbuatan tersangka memenuhi pasal yang disangkakan.");
    const d3 = await simpanDraf(penyidik2, id, bersih);
    await tolak(() => simpanDraf(penyidik, id, bersih), /tidak berwenang/);
    const r = await finalkanResume(penyidik2, d3.id);
    const dok = await db.dokumen.findUniqueOrThrow({ where: { id: r.dokumenId }, include: { versi: true } });
    assert.equal(dok.jenisKode, "RESUME");
    assert.equal(dok.versi[0].mime, "application/pdf");
    assert.equal((await db.drafResume.findUniqueOrThrow({ where: { id: d3.id } })).final, true);
    await tolak(() => finalkanResume(penyidik2, d3.id), /sudah difinalkan/);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
