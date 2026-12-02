/**
 * Uji fase 9: tahanan — TH-01 pencatatan, TH-02 penghitung & peringatan, TH-03 pengajuan perpanjangan (templat),
 * TH-04 pembebasan demi hukum (tidak bisa diabaikan tanpa atasan), B-05 integrasi dasbor/checklist.
 */
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { db } from "../src/lib/db";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { ekstrakTeks, tutupOcr } from "../src/lib/dokumen/ocr";
import { deteksiJenis } from "../src/lib/dokumen/deteksi";
import { periksaKelengkapan } from "../src/lib/berkas/kelengkapan";
import { hitungDasbor } from "../src/lib/dasbor";
import { isoTanggal, tanggalWib } from "../src/lib/rtls/layanan";
import {
  ajukanAbaikan, ajukanPerpanjangan, batasMaksimum, bebaskan, catatTahanan, hakTahanan, hitungBerakhir, periksaDemiHukum, pindaiTahanan,
  putuskanAbaikan, putuskanPengajuan, ringkasTahanan, tahapBerikut, tambahTahap,
} from "../src/lib/tahanan/layanan";
import { suratPermintaanPerpanjangan } from "../src/lib/tahanan/surat";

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
const JAM = 3_600_000, HARI = 86_400_000;
const T0 = Date.now();
const pada = (ms: number) => new Date(T0 + ms);
const lokal = (d: Date) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");

async function main() {
  const [penyidik, penyidik2, kanit, mindik, wassidik] = await Promise.all(["penyidik", "penyidik2", "kanit", "mindik", "wassidik"].map(pengguna));
  const perkara = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } } });
  const id = perkara.id;
  const [a, b, c] = await Promise.all([
    db.pihak.create({ data: { perkaraId: id, peran: "TERSANGKA", nama: "Rudi Hartono", tanggalLahir: new Date("1990-05-01"), urutan: 10 } }),
    db.pihak.create({ data: { perkaraId: id, peran: "TERSANGKA", nama: "Andi Pratama", tanggalLahir: new Date(T0 - 15 * 365 * HARI), urutan: 11 } }),
    db.pihak.create({ data: { perkaraId: id, peran: "TERSANGKA", nama: "Citra Lestari", tanggalLahir: new Date("1995-01-01"), urutan: 12 } }),
  ]);
  const pelapor = await db.pihak.findFirstOrThrow({ where: { perkaraId: id, peran: "PELAPOR" } });
  const dok = async (jenisKode: string, pihakId: string | null, judul: string) =>
    (await unggahDokumen(penyidik, id, { jenisKode, judul, nomorSurat: `${jenisKode}/${judul.length}`, tanggalDokumen: isoTanggal(new Date()), pihakId: pihakId ?? "" }, { nama: "s.txt", isi: Buffer.from(judul) })).dokumenId;
  const spKapA = await dok("SP_KAP", a.id, "SP Kap Rudi"), spHanA = await dok("SP_HAN", a.id, "SP Han Rudi"), panjangA = await dok("PERPANJANGAN_HAN", a.id, "Perpanjangan PU Rudi");
  const penetapanA = await dok("PENETAPAN_PN", null, "Penetapan PN perpanjangan"), keluarA = await dok("SP_KELUAR_HAN", a.id, "SP Keluar Rudi");
  const spKapPelapor = await dok("SP_KAP", pelapor.id, "SP Kap salah orang");
  let tA = "";

  await uji("TH-02 konfigurasi: 7 tahap dimuat, ditandai belum diverifikasi tim hukum", async () => {
    const batas = await db.batasPenahanan.findMany();
    assert.equal(batas.length, 7);
    assert.ok(batas.every((x) => !x.terverifikasi));
    assert.equal(batas.find((x) => x.kode === "PENAHANAN_PENYIDIK")!.hari, 20);
  });

  await uji("TH-02 penghitung: penangkapan × 24 jam; penahanan per hari kalender WIB; rantai perpanjangan; anak", async () => {
    assert.equal(hitungBerakhir("PENANGKAPAN", new Date("2026-12-01T10:00:00+07:00"), 1).toISOString(), new Date("2026-12-02T10:00:00+07:00").toISOString());
    assert.equal(hitungBerakhir("PENAHANAN", new Date("2026-12-02T15:00:00+07:00"), 20).getTime(), tanggalWib("2026-12-22").getTime() - 1, "hari ke-20 berakhir pukul 24.00 tanggal 21");
    const batas = await db.batasPenahanan.findMany();
    assert.deepEqual(tahapBerikut(batas, null, false).map((x) => x.kode), ["PENANGKAPAN", "PENAHANAN_PENYIDIK"]);
    assert.deepEqual(tahapBerikut(batas, null, true).map((x) => x.kode), ["PENANGKAPAN", "PENAHANAN_PENYIDIK_ANAK"]);
    assert.deepEqual(tahapBerikut(batas, "PERPANJANGAN_PN_2", false), []);
    const mulai = new Date("2026-12-02T15:00:00+07:00");
    const maks = batasMaksimum(batas, [{ kode: "PENAHANAN_PENYIDIK", jenis: "PENAHANAN", mulai, berakhir: hitungBerakhir("PENAHANAN", mulai, 20) }], false)!;
    assert.equal(maks.getTime(), tanggalWib("2027-04-01").getTime() - 1, "20 + 40 + 30 + 30 = 120 hari");
    const maksAnak = batasMaksimum(batas, [{ kode: "PENAHANAN_PENYIDIK_ANAK", jenis: "PENAHANAN", mulai, berakhir: hitungBerakhir("PENAHANAN", mulai, 7) }], true)!;
    assert.equal(maksAnak.getTime(), tanggalWib("2026-12-17").getTime() - 1, "anak: 7 + 8 = 15 hari");
  });

  await uji("TH-01 validasi pencatatan: hak unit, tersangka, dasar surat sesuai jenis & pihak", async () => {
    const isi = { pihakId: a.id, kode: "PENANGKAPAN", mulai: lokal(pada(-2 * JAM)), dokumenId: spKapA };
    await tolak(() => catatTahanan(penyidik2, id, isi), /tidak berwenang/);
    await tolak(() => catatTahanan(wassidik, id, isi), /tidak berwenang/);
    await tolak(() => catatTahanan(penyidik, id, { ...isi, pihakId: pelapor.id }), /tersangka/);
    await tolak(() => catatTahanan(penyidik, id, { ...isi, dokumenId: spHanA }), /harus berjenis: SP_KAP/);
    await tolak(() => catatTahanan(penyidik, id, { ...isi, dokumenId: spKapPelapor }), /pihak lain/);
    await tolak(() => catatTahanan(penyidik, id, { ...isi, mulai: lokal(pada(2 * HARI)) }), /masa depan/);
    await tolak(() => catatTahanan(penyidik, id, { ...isi, kode: "PERPANJANGAN_PU" }), /tidak dapat menjadi tahap pertama/);
    assert.ok((await hakTahanan(mindik, id)).ubah, "Mindik (U pada matriks tahanan) boleh mencatat");
  });

  await uji("TH-01: penangkapan → penahanan dalam masa penangkapan; tidak bisa dicatat ganda", async () => {
    const t = await catatTahanan(penyidik, id, { pihakId: a.id, kode: "PENANGKAPAN", mulai: lokal(pada(-2 * JAM)), dokumenId: spKapA });
    tA = t.id;
    await tolak(() => catatTahanan(penyidik, id, { pihakId: a.id, kode: "PENANGKAPAN", mulai: lokal(pada(-JAM)), dokumenId: spKapA }), /masih tercatat/);
    await tolak(() => tambahTahap(penyidik, tA, { kode: "PENAHANAN_PENYIDIK", mulai: lokal(pada(-3 * HARI)), jenisTahanan: "RUTAN", lokasi: "Rutan Bareskrim", dokumenId: spHanA }), /selama masa penangkapan/);
    await tolak(() => tambahTahap(penyidik, tA, { kode: "PENAHANAN_PENYIDIK", mulai: lokal(pada(-JAM)), dokumenId: spHanA }), /Jenis tahanan dan lokasi/);
    const th = await tambahTahap(penyidik, tA, { kode: "PENAHANAN_PENYIDIK", mulai: lokal(pada(-JAM)), jenisTahanan: "RUTAN", lokasi: "Rutan Bareskrim", dokumenId: spHanA });
    assert.equal(th.hari, 20);
    assert.equal(th.berakhir.getTime(), tanggalWib(isoTanggal(pada(-JAM))).getTime() + 20 * HARI - 1);
    const r = await ringkasTahanan((await db.tahanan.findUniqueOrThrow({ where: { id: tA }, include: { tahap: { orderBy: { urutan: "asc" } }, pengajuan: true } })));
    assert.equal(r.berikut.map((x) => x.kode).join(), "PERPANJANGAN_PU");
    assert.ok(r.sisa && r.sisa.hari >= 18 && r.sisa.hari <= 19);
  });

  await uji("R-04/TH-02: peringatan H-7/H-3/H-1 ke unit & atasan, sekali per ambang; tanpa nama tersangka", async () => {
    const akhir = (await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: tA }, orderBy: { urutan: "desc" } })).berakhir;
    await pindaiTahanan(new Date(akhir.getTime() - 2 * HARI));
    await pindaiTahanan(new Date(akhir.getTime() - 2 * HARI));
    const n = await db.notifikasi.findMany({ where: { jenis: "TAHANAN_BATAS", judul: { startsWith: "H-3" } } });
    assert.deepEqual(new Set(n.map((x) => x.penggunaId)), new Set([penyidik.id, kanit.id, (await pengguna("kasubdit")).id]));
    assert.ok(n.every((x) => !/Rudi/.test(x.judul + x.isi)));
    assert.match(n[0].isi, /Ajukan perpanjangan oleh penuntut umum/);
  });

  await uji("TH-03: pengajuan perpanjangan dari templat & keputusan → tahap menyambung", async () => {
    await tolak(() => ajukanPerpanjangan(penyidik, tA, { kode: "PERPANJANGAN_PN_1", nomorSurat: "B/1", tanggal: isoTanggal(new Date()), alasan: "Pemeriksaan saksi dan ahli belum selesai dilakukan" }), /Tidak ada perpanjangan yang sah/);
    await tolak(() => ajukanPerpanjangan(penyidik, tA, { kode: "PERPANJANGAN_PU", nomorSurat: "B/1", tanggal: isoTanggal(new Date()), alasan: "singkat" }), /alasan/);
    const aj = await ajukanPerpanjangan(penyidik, tA, { kode: "PERPANJANGAN_PU", nomorSurat: "B/77/XII/2026", tanggal: isoTanggal(new Date()), alasan: "Pemeriksaan saksi dan ahli forensik digital belum selesai" });
    assert.equal(aj.ditujukan, "PENUNTUT_UMUM");
    await tolak(() => ajukanPerpanjangan(penyidik, tA, { kode: "PERPANJANGAN_PU", nomorSurat: "B/78", tanggal: isoTanggal(new Date()), alasan: "Pemeriksaan saksi dan ahli forensik digital belum selesai" }), /sudah ada/);
    const surat = await suratPermintaanPerpanjangan(aj.id);
    assert.equal((await PDFDocument.load(surat.isi)).getPageCount() >= 1, true);
    const teks = (await ekstrakTeks(surat.isi, deteksiJenis(surat.isi, "s.pdf")!)).teks;
    assert.match(teks, /B\/77\/XII\/2026/);
    assert.match(teks, /Perpanjangan oleh Penuntut Umum/i);
    assert.match(teks, /Rudi Hartono/);
    await tolak(() => putuskanPengajuan(penyidik, aj.id, { dikabulkan: true, tanggalKeputusan: isoTanggal(new Date()) }), /surat perpanjangan/);
    const sebelum = await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: tA }, orderBy: { urutan: "desc" } });
    await putuskanPengajuan(penyidik, aj.id, { dikabulkan: true, nomorKeputusan: "PRINT-1", tanggalKeputusan: isoTanggal(new Date()), dokumenId: panjangA });
    const pu = await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: tA }, orderBy: { urutan: "desc" } });
    assert.equal(pu.kode, "PERPANJANGAN_PU");
    assert.equal(pu.mulai.getTime(), sebelum.berakhir.getTime() + 1, "menyambung tanpa jeda");
    assert.equal(pu.berakhir.getTime(), sebelum.berakhir.getTime() + 40 * HARI);
    assert.equal((await db.pengajuanPerpanjangan.findUniqueOrThrow({ where: { id: aj.id } })).status, "DIKABULKAN");
    await tolak(() => tambahTahap(penyidik, tA, { kode: "PERPANJANGAN_PN_1", dokumenId: penetapanA }), /syarat/);
  });

  let akhirPu = new Date();
  await uji("TH-04: masa habis tanpa perpanjangan → ditandai otomatis harus dibebaskan; tidak bisa diperpanjang sepihak", async () => {
    akhirPu = (await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: tA }, orderBy: { urutan: "desc" } })).berakhir;
    const lewat = new Date(akhirPu.getTime() + JAM);
    assert.equal(await periksaDemiHukum({ id: tA }, new Date(akhirPu.getTime() - JAM)), 0);
    assert.equal(await periksaDemiHukum({ id: tA }, lewat), 1);
    assert.equal((await db.tahanan.findUniqueOrThrow({ where: { id: tA } })).status, "HARUS_DIBEBASKAN");
    assert.equal(await db.notifikasi.count({ where: { jenis: "TAHANAN_DEMI_HUKUM", penggunaId: wassidik.id } }), 1, "Wassidik diberi tahu");
    await tolak(() => tambahTahap(penyidik, tA, { kode: "PERPANJANGAN_PN_1", dokumenId: penetapanA, alasanSyarat: "Ancaman pidana penjara lebih dari sembilan tahun" }, lewat), /harus dibebaskan demi hukum/);
    const k = await periksaKelengkapan(id);
    assert.ok(k.butir.some((x) => x.warna === "merah" && /harus dibebaskan demi hukum/.test(x.teks)));
    const d = await hitungDasbor(kanit);
    assert.equal(d.tahanan.harusBebas, 1);
    assert.equal(d.progres.find((x) => x.id === id)!.risiko, "tinggi");
  });

  await uji("TH-04: penanda hanya dapat diabaikan bila perpanjangan tepat waktu + persetujuan atasan (bukan pengaju)", async () => {
    const lewat = new Date(akhirPu.getTime() + JAM);
    const isi = { kode: "PERPANJANGAN_PN_1", dokumenId: penetapanA, nomorKeputusan: "W10.U1/123/HK", alasan: "Penetapan PN diterima sebelum masa habis tetapi baru dicatat hari ini" };
    await tolak(() => ajukanAbaikan(penyidik, tA, { ...isi, tanggalKeputusan: isoTanggal(new Date(akhirPu.getTime() + 2 * HARI)) }), /setelah masa tahanan berakhir/);
    await ajukanAbaikan(penyidik, tA, { ...isi, tanggalKeputusan: isoTanggal(new Date(akhirPu.getTime() - 2 * HARI)) });
    await tolak(() => putuskanAbaikan(penyidik, tA, true, "", lewat), /Hanya atasan/);
    await tolak(() => putuskanAbaikan(wassidik, tA, true, "", lewat), /Hanya atasan/);
    await putuskanAbaikan(kanit, tA, true, "Penetapan diperiksa, tanggal sesuai", lewat);
    const t = await db.tahanan.findUniqueOrThrow({ where: { id: tA }, include: { tahap: { orderBy: { urutan: "desc" }, take: 1 } } });
    assert.equal(t.status, "AKTIF");
    assert.equal(t.abaikan, null);
    assert.equal(t.tahap[0].kode, "PERPANJANGAN_PN_1");
    assert.equal(t.tahap[0].mulai.getTime(), akhirPu.getTime() + 1);
    const audit = await db.auditLog.findFirstOrThrow({ where: { aksi: "DEMI_HUKUM_DIABAIKAN", objekId: id } });
    assert.equal((audit.detail as { diajukanOleh: string }).diajukanOleh, penyidik.id);
    assert.equal(audit.penggunaId, kanit.id);
  });

  await uji("Pembebasan: wajib dasar surat; terlambat dari batas → pelanggaran tercatat & Wassidik diberi tahu", async () => {
    const akhir = (await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: tA }, orderBy: { urutan: "desc" } })).berakhir;
    const kini = new Date(akhir.getTime() + 3 * HARI);
    const isi = { alasan: "DEMI_HUKUM", waktu: lokal(new Date(akhir.getTime() + 2 * HARI)), dokumenId: keluarA };
    await tolak(() => bebaskan(penyidik, tA, { ...isi, dokumenId: spHanA }, kini), /harus berjenis/);
    await tolak(() => bebaskan(penyidik, tA, { ...isi, alasan: "LAINNYA" }, kini), /Jelaskan/);
    await bebaskan(penyidik, tA, isi, kini);
    const t = await db.tahanan.findUniqueOrThrow({ where: { id: tA } });
    assert.equal(t.status, "DIBEBASKAN");
    assert.ok(t.terlambatJam! >= 47 && t.terlambatJam! <= 49);
    assert.equal(await db.notifikasi.count({ where: { jenis: "PELANGGARAN_BATAS_TAHANAN", penggunaId: wassidik.id } }), 1);
    await tolak(() => bebaskan(penyidik, tA, isi, kini), /tidak aktif/);
  });

  await uji("Tersangka anak: batas anak otomatis (7 + 8 hari); Tahap II", async () => {
    const spHanB = await dok("SP_HAN", b.id, "SP Han Andi"), keluarB = await dok("BA_KELUAR_HAN", b.id, "BA Keluar Andi");
    const isi = { pihakId: b.id, mulai: lokal(pada(-JAM)), jenisTahanan: "RUTAN", lokasi: "LPKA", dokumenId: spHanB };
    await tolak(() => catatTahanan(penyidik, id, { ...isi, kode: "PENAHANAN_PENYIDIK" }), /tersangka anak/);
    const t = await catatTahanan(mindik, id, { ...isi, kode: "PENAHANAN_PENYIDIK_ANAK" });
    assert.equal(t.anak, true);
    const r = await ringkasTahanan(await db.tahanan.findUniqueOrThrow({ where: { id: t.id }, include: { tahap: { orderBy: { urutan: "asc" } }, pengajuan: true } }));
    assert.equal(r.berikut.map((x) => x.kode).join(), "PERPANJANGAN_PU_ANAK");
    assert.equal(r.maksimum!.getTime(), tanggalWib(isoTanggal(pada(-JAM))).getTime() + 15 * HARI - 1);
    await bebaskan(penyidik, t.id, { alasan: "TAHAP_II", waktu: lokal(new Date()), dokumenId: keluarB });
    const s = await db.tahanan.findUniqueOrThrow({ where: { id: t.id } });
    assert.equal(s.status, "DISERAHKAN_TAHAP_II");
    assert.equal(s.terlambatJam, null);
  });

  await uji("Penangkapan habis tanpa penahanan → peringatan < 6 jam, lalu harus dibebaskan", async () => {
    const spKapC = await dok("SP_KAP", c.id, "SP Kap Citra");
    const t = await catatTahanan(penyidik, id, { pihakId: c.id, kode: "PENANGKAPAN", mulai: lokal(pada(-JAM)), dokumenId: spKapC });
    const akhir = (await db.tahapTahanan.findFirstOrThrow({ where: { tahananId: t.id } })).berakhir;
    await pindaiTahanan(new Date(akhir.getTime() - 3 * JAM));
    assert.equal(await db.notifikasi.count({ where: { judul: { startsWith: "Penangkapan berakhir < 6 jam" }, penggunaId: penyidik.id } }), 1);
    await pindaiTahanan(new Date(akhir.getTime() + 60_000));
    assert.equal((await db.tahanan.findUniqueOrThrow({ where: { id: t.id } })).status, "HARUS_DIBEBASKAN");
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await tutupOcr(); await db.$disconnect(); });
