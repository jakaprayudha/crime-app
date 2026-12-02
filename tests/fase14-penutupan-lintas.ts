/**
 * Uji fase 14: RJ (B-10) & SP3 dengan persetujuan bertingkat dan pemberitahuan, praperadilan (paket jawaban, putusan → pemulihan),
 * RM-04 akses room pendukung, RM-05 pelimpahan antar-room (Polda → Bareskrim) tanpa kehilangan riwayat, laporan Wassidik & Ahli,
 * ekspor bertanda air (PDF & Excel), kanal email/SMS, mode luring (idempoten + konflik).
 * Kriteria: perkara bisa ditutup "Selesai — RJ"/SP3; pelimpahan antar-room tanpa kehilangan riwayat.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { db } from "../src/lib/db";
import { buatPerkara } from "../src/lib/perkara/simpan";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { ekstrakTeks, tutupOcr } from "../src/lib/dokumen/ocr";
import { deteksiJenis } from "../src/lib/dokumen/deteksi";
import { wherePerkara } from "../src/lib/akses";
import { hitungDasbor, laporanBulanan, bulanIni } from "../src/lib/dasbor";
import { catatPengirimanPemberitahuan, evaluasiRj, putuskan, suratPemberitahuan, usulkan } from "../src/lib/penutupan/layanan";
import { catatPraperadilan, catatPutusan, paketJawaban } from "../src/lib/praperadilan/layanan";
import { ajukanPelimpahanManual, putuskanPelimpahan } from "../src/lib/penempatan/tempatkan";
import { aksesPendukung, perkaraPendukung } from "../src/lib/lintas/pendukung";
import { laporanAhli, laporanWassidik } from "../src/lib/laporan/layanan";
import { tandaAir, teksTandaAir } from "../src/lib/berkas/pdf";
import { buatXlsx } from "../src/lib/ekspor/xlsx";
import { kirimNotifikasi } from "../src/lib/notifikasi";
import { prosesKiriman } from "../src/lib/kanal/kirim";
import { direktoriPenyimpanan } from "../src/lib/penyimpanan";
import { dataLuring, terimaDraf } from "../src/lib/luring/sinkron";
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
const hariIni = () => isoTanggal(new Date());

async function perkaraBaru(nrp: string, nomor: string, pasal: [string, string][], tambahan: object = {}) {
  const p = await pengguna(nrp);
  const pasalIds = await Promise.all(pasal.map(async ([uu, n]) => ({ pasalId: (await db.pasal.findUniqueOrThrow({ where: { uuKode_nomor: { uuKode: uu, nomor: n } } })).id })));
  const r = await buatPerkara(p, {
    nomorLp: `LP/B/${nomor}/XII/2026/SPKT/UJI`, tanggalLp: "2026-12-01", judul: `Perkara uji ${nomor}`, uraian: "Terlapor mengunggah tuduhan di media sosial terhadap pelapor yang dibaca banyak orang.",
    tempusMulai: "2026-11-20T10:00", locusAlamat: "Jl. Uji 1", locusKota: "Jakarta Selatan", locusProvinsi: "DKI Jakarta", buktiElektronikUtama: true,
    pihak: [{ kunci: "p1", peran: "PELAPOR", jenis: "ORANG", nama: "Pelapor Uji" }, { kunci: "t1", peran: "TERSANGKA", jenis: "ORANG", nama: "Tersangka Uji", tanggalLahir: "1990-01-01" }],
    pasal: pasalIds, ...tambahan,
  });
  return db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId }, include: { pihak: true } });
}

async function main() {
  const [penyidik, kanit, kasubdit, direktur, wassidik, penyidikPmj, kasubditPmj, penyidikEksus, penyidikUm] = await Promise.all(["penyidik", "kanit", "kasubdit", "direktur", "wassidik", "penyidik-pmj", "kasubdit-pmj-siber", "penyidik-eksus", "penyidik-um"].map(pengguna));
  const dok = async (p: typeof penyidik, perkaraId: string, jenisKode: string, judul: string) => (await unggahDokumen(p, perkaraId, { jenisKode, judul, tanggalDokumen: hariIni() }, { nama: "d.txt", isi: Buffer.from(judul) })).dokumenId;
  const PASAL_RJ: [string, string][] = [["UU_ITE", "27A jo. 45 ayat (4)"]];

  await uji("B-10: syarat RJ — dikecualikan TPPU; memenuhi untuk pencemaran (ancaman ringan); residivis menggugurkan", async () => {
    const p104 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/104/" } } });
    const e104 = await evaluasiRj(p104.id);
    assert.equal(e104.memenuhi, false);
    assert.ok(e104.gagal.some((g) => /TPPU/.test(g)));
    const x = await perkaraBaru("penyidik", "901", PASAL_RJ);
    assert.ok((await evaluasiRj(x.id)).memenuhi);
    const ts = x.pihak.find((y) => y.peran === "TERSANGKA")!;
    await db.pihak.update({ where: { id: ts.id }, data: { residivis: true } });
    assert.ok((await evaluasiRj(x.id)).gagal.includes("Tersangka residivis"));
    await db.pihak.update({ where: { id: ts.id }, data: { residivis: false } });
  });

  let sp3Perkara = "";
  await uji("SP3: alasan baku + gelar wajib; persetujuan Kanit → Kasubdit/Direktur; tahanan menghalangi; perkara berstatus SP3", async () => {
    const x = await perkaraBaru("penyidik", "902", PASAL_RJ);
    sp3Perkara = x.id;
    const u = (await db.pengguna.findFirst({ where: { roomId: x.unitId!, peran: "PENYIDIK" } }))!;
    const gelar = await dok(u, x.id, "NOTULEN_GELAR", "Notulen gelar penghentian");
    await tolak(() => usulkan(u, x.id, { jenis: "SP3", alasan: "TIDAK_CUKUP_BUKTI", gelarDokumenId: "" }), /gelar/);
    await tolak(() => usulkan(u, x.id, { jenis: "SP3", alasan: "DEMI_HUKUM", gelarDokumenId: gelar }), /demi hukum wajib menyebut/);
    await tolak(() => usulkan(u, x.id, { jenis: "SP3", alasan: "KARENA_LAIN", gelarDokumenId: gelar }), /daftar baku/);
    const usul = await usulkan(u, x.id, { jenis: "SP3", alasan: "DEMI_HUKUM", rincian: "Pengaduan dicabut (delik aduan)", gelarDokumenId: gelar, dasarHukum: "Pasal 27A UU ITE delik aduan" });
    await tolak(() => usulkan(u, x.id, { jenis: "SP3", alasan: "TIDAK_CUKUP_BUKTI", gelarDokumenId: gelar }), /masih ada usulan/i);
    await tolak(() => putuskan(penyidikUm, usul.id, true, ""), /Kanit unit|Kasubdit/);
    const pemutusPertama = usul.status === "USULAN" ? (await db.pengguna.count({ where: { roomId: x.unitId!, peran: "KANIT" } }) ? kanit : kasubdit) : null;
    if (pemutusPertama) await putuskan(pemutusPertama, usul.id, true, "");
    if (pemutusPertama?.id === kasubdit.id) await tolak(() => putuskan(kasubdit, usul.id, true, ""), /bukan yang memutus tahap pertama/);
    const ts = x.pihak.find((y) => y.peran === "TERSANGKA")!;
    const th = await db.tahanan.create({ data: { perkaraId: x.id, nomor: 1, pihakId: ts.id, dibuatOlehId: u.id } });
    const akhir = pemutusPertama?.id === kasubdit.id ? direktur : kasubdit;
    await tolak(() => putuskan(akhir, usul.id, true, "Penghentian disetujui"), /dalam tahanan/);
    await db.tahanan.update({ where: { id: th.id }, data: { status: "DIBEBASKAN" } });
    await putuskan(akhir, usul.id, true, "Penghentian disetujui");
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: x.id } })).status, "SP3");
    const pb = await db.pemberitahuanPenutupan.findMany({ where: { penutupanId: usul.id } });
    assert.deepEqual(pb.map((b) => b.penerima).sort(), ["PELAPOR", "PENUNTUT_UMUM", "TERSANGKA"]);
    const surat = await suratPemberitahuan(pb[0].id);
    const ts2 = (await ekstrakTeks(surat.isi, deteksiJenis(surat.isi, "s.pdf")!)).teks.replace(/\s+/g, " ");
    assert.match(ts2, /dihentikan dengan alasan: Dihentikan demi hukum \(Pengaduan dicabut/);
    await tolak(() => catatPengirimanPemberitahuan(u, pb[0].id, { cara: "MERPATI", dikirimPada: hariIni() }), /tidak dikenal/);
    await catatPengirimanPemberitahuan(u, pb[0].id, { cara: "POS", dikirimPada: hariIni() });
    assert.ok((await db.pemberitahuanPenutupan.findUniqueOrThrow({ where: { id: pb[0].id } })).dikirimPada);
  });

  await uji("RJ: perdamaian (pertemuan, kesepakatan, pemenuhan) diverifikasi Kanit → final → \"Selesai — RJ\"", async () => {
    const x = await perkaraBaru("penyidik", "903", PASAL_RJ);
    const u = (await db.pengguna.findFirst({ where: { roomId: x.unitId!, peran: "PENYIDIK" } }))!;
    const [gelar, sepakat, penuhi] = [await dok(u, x.id, "NOTULEN_GELAR", "Gelar khusus RJ"), await dok(u, x.id, "KESEPAKATAN_RJ", "Kesepakatan damai"), await dok(u, x.id, "PEMENUHAN_RJ", "Kuitansi ganti rugi")];
    const dasar = { jenis: "RJ", alasan: "PERDAMAIAN", gelarDokumenId: gelar, pemohon: "Pelapor & tersangka", kesepakatanDokumenId: sepakat, pemenuhanDokumenId: penuhi };
    await tolak(() => usulkan(u, x.id, dasar), /pertemuan perdamaian/);
    await tolak(() => usulkan(u, x.id, { ...dasar, pertemuan: [{ tanggal: hariIni(), hadir: "Pelapor, tersangka" }], pemenuhanDokumenId: "" }), /pemenuhan/);
    const usul = await usulkan(u, x.id, { ...dasar, pertemuan: [{ tanggal: hariIni(), hadir: "Pelapor, tersangka, Ketua RT", tokoh: "Ketua RT 05" }] });
    const adaKanit = await db.pengguna.count({ where: { roomId: x.unitId!, peran: "KANIT" } });
    const pertama = adaKanit ? kanit : kasubdit, akhir = adaKanit ? kasubdit : direktur;
    await tolak(() => putuskan(pertama, usul.id, true, ""), /Verifikasi kesepakatan/);
    await putuskan(pertama, usul.id, true, "", true);
    await putuskan(akhir, usul.id, true, "Perdamaian sah");
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: x.id } })).status, "SELESAI_RJ");
    assert.ok((await db.penutupan.findUniqueOrThrow({ where: { id: usul.id } })).pemenuhanTerverifikasi);
    const d = await hitungDasbor(wassidik);
    assert.ok(d.jumlah.SELESAI_RJ >= 1 && d.jumlah.SP3 >= 1);
    const l = await laporanBulanan(kasubdit, bulanIni());
    assert.ok(l.total.selesaiRj >= 1 && l.total.selesaiSp3 >= (adaKanit ? 0 : 0));
  });

  await uji("Praperadilan atas SP3: paket jawaban dari berkas; putusan dikabulkan → perkara dibuka kembali + RTLS pemulihan", async () => {
    const x = await db.perkara.findUniqueOrThrow({ where: { id: sp3Perkara } });
    const u = (await db.pengguna.findFirst({ where: { roomId: x.unitId!, peran: "PENYIDIK" } }))!;
    await tolak(() => catatPraperadilan(penyidikUm, x.id, { objek: "SP3", pemohon: "Pelapor", nomorPerkaraPn: "1/Pid.Pra/2026/PN Jkt.Sel", pengadilan: "PN Jakarta Selatan", kuasaHukum: "Bidkum Polri" }), /tidak berwenang/);
    const pr = await catatPraperadilan(u, x.id, { objek: "SP3", pemohon: "Pelapor Uji", nomorPerkaraPn: "1/Pid.Pra/2026/PN Jkt.Sel", pengadilan: "PN Jakarta Selatan", kuasaHukum: "Bidkum Polda Metro", jadwalSidang: [hariIni()] });
    const paket = await paketJawaban(u, pr.id);
    const teks = (await ekstrakTeks(paket.isi, deteksiJenis(paket.isi, "p.pdf")!)).teks;
    assert.match(teks, /PAKET JAWABAN PRAPERADILAN/);
    assert.match(teks, /Notulen gelar penghentian/);
    const putusan = await dok(u, x.id, "PUTUSAN_PRAPERADILAN", "Putusan praperadilan 1/Pid.Pra");
    await tolak(() => catatPutusan(u, pr.id, { putusan: "DIKABULKAN", tanggal: hariIni(), amar: "Mengabulkan permohonan", dokumenId: "" }), /Lampirkan/);
    const t = await catatPutusan(u, pr.id, { putusan: "DIKABULKAN", tanggal: hariIni(), amar: "Menyatakan SP3 tidak sah dan memerintahkan penyidikan dilanjutkan", dokumenId: putusan });
    assert.match(t!.tindakan, /^\[Putusan praperadilan .*\] Lanjutkan penyidikan/);
    assert.equal(t!.persetujuan, "MENUNGGU");
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: x.id } })).status, "PENYIDIKAN");
    assert.equal(await db.penutupan.count({ where: { perkaraId: x.id, status: "FINAL" } }), 1, "riwayat SP3 tetap tersimpan");
    await tolak(() => catatPutusan(u, pr.id, { putusan: "DITOLAK", tanggal: hariIni(), amar: "Menolak permohonan pemohon", dokumenId: putusan }), /sudah dicatat/);
    assert.ok(await db.notifikasi.count({ where: { penggunaId: wassidik.id, jenis: "PRAPERADILAN_PUTUSAN" } }));
  });

  await uji("RM-05: pelimpahan Polda → Bareskrim diajukan atasan asal, diterima atasan tujuan; berkas & riwayat utuh", async () => {
    const x = await perkaraBaru("penyidik-pmj", "904", PASAL_RJ);
    await dok(penyidikPmj, x.id, "LP", "LP perkara pelimpahan");
    const tujuan = await db.room.findFirstOrThrow({ where: { kode: "BARESKRIM.SIBER.S1" } });
    await tolak(() => ajukanPelimpahanManual(penyidikPmj, x.id, tujuan.id, "Jaringan lintas provinsi, ditangani Bareskrim"), /Kasubdit\/Direktur room asal/);
    await tolak(() => ajukanPelimpahanManual(kasubditPmj, x.id, tujuan.id, "singkat"), /min. 20/);
    const u = await ajukanPelimpahanManual(kasubditPmj, x.id, tujuan.id, "Jaringan pelaku lintas provinsi; korban di beberapa Polda, ditangani Bareskrim");
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kasubdit.id, jenis: "PELIMPAHAN_MASUK" } }));
    await tolak(() => putuskanPelimpahan(kasubditPmj, u.id, true, ""), /room tujuan/);
    const sebelum = { dok: await db.dokumen.count({ where: { perkaraId: x.id } }), pen: await db.penempatan.count({ where: { perkaraId: x.id } }) };
    await putuskanPelimpahan(kasubdit, u.id, true, "Diterima Subdit I Siber");
    const y = await db.perkara.findUniqueOrThrow({ where: { id: x.id }, include: { unit: true, kesatuan: true } });
    assert.ok(y.unit!.kode.startsWith("BARESKRIM.SIBER.S1."));
    assert.equal(y.kesatuan.kode, "BARESKRIM");
    assert.equal(await db.dokumen.count({ where: { perkaraId: x.id } }), sebelum.dok, "dokumen utuh");
    assert.equal(await db.penempatan.count({ where: { perkaraId: x.id } }), sebelum.pen, "riwayat penempatan utuh (usulan berubah status)");
    assert.equal((await db.penempatan.findUniqueOrThrow({ where: { id: u.id } })).status, "PELIMPAHAN_DISETUJUI");
    assert.ok(await db.auditLog.count({ where: { aksi: "PELIMPAHAN_DISETUJUI", objekId: x.id } }));
    assert.equal(await db.perkara.count({ where: { AND: [{ id: x.id }, await wherePerkara(penyidikPmj)] } }), 0, "room asal tidak lagi melihat");
  });

  await uji("RM-04: room pendukung (Eksus) melihat perkara secara terbatas & tercatat; room lain tidak", async () => {
    const daftar = await perkaraPendukung(penyidikEksus);
    assert.ok(daftar.some((x) => x.nomorLp.includes("/101/")));
    const p101 = daftar.find((x) => x.nomorLp.includes("/101/"))!;
    assert.ok(await aksesPendukung(penyidikEksus, p101.id));
    assert.ok(await db.auditLog.count({ where: { aksi: "AKSES_PENDUKUNG", penggunaId: penyidikEksus.id } }));
    assert.equal(await aksesPendukung(penyidikUm, p101.id), null);
    assert.equal((await perkaraPendukung(penyidik)).some((x) => x.id === p101.id), false, "room utama tidak tercantum sebagai pendukung");
  });

  await uji("Laporan Wassidik (batas tahanan, tenggat) & kinerja Ahli per bidang/instansi", async () => {
    const dari = new Date("2026-01-01"), sampai = new Date("2028-01-01");
    const w = await laporanWassidik(wassidik, dari, sampai);
    assert.ok(w.rincian.some((r) => r.jenis === "BATAS_TAHANAN"));
    assert.ok(w.ringkasan.length >= 1);
    await tolak(() => laporanWassidik(penyidik, dari, sampai), /Wassidik/);
    const a = await laporanAhli(wassidik, dari, sampai);
    const fd = a.perBidang.find((b) => /Forensik digital/.test(b.nama))!;
    assert.ok(fd.permintaan >= 1 && fd.selesai >= 1 && fd.rataRespons !== null);
    assert.ok(a.perInstansi.some((b) => b.nama === "Universitas Indonesia"));
  });

  await uji("Ekspor bertanda air: PDF (setiap halaman) & Excel (header + baris) memuat nama pengunduh", async () => {
    const asal = await PDFDocument.create(); asal.addPage(); asal.addPage();
    const t = teksTandaAir(penyidik);
    const hasil = await tandaAir(Buffer.from(await asal.save()), t);
    const d = await PDFDocument.load(hasil);
    assert.equal(d.getPageCount(), 2);
    assert.match(d.getKeywords() ?? "", /Budi Santoso \(penyidik\)/);
    const x = await buatXlsx("Uji", t, [{ nama: "L1", kolom: ["A", "B"], baris: [["x", 1]] }]);
    assert.equal(x.subarray(0, 2).toString(), "PK");
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(x as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    assert.match(String(ws.getCell("A2").value), /Diunduh oleh Budi Santoso/);
    assert.match(ws.headerFooter.oddHeader ?? "", /Diunduh oleh/);
  });

  await uji("Kanal email/SMS: diantrekan sesuai kontak & jenis mendesak; diproses ke berkas outbox bila SMTP/gateway belum diatur", async () => {
    await db.pengguna.update({ where: { id: penyidik.id }, data: { email: "budi@uji.polri.go.id", telepon: "0811000001" } });
    await kirimNotifikasi([penyidik.id], { jenis: "RTLS_PERSETUJUAN", judul: "Uji kanal biasa", isi: "isi" });
    await kirimNotifikasi([penyidik.id], { jenis: "TAHANAN_DEMI_HUKUM", judul: "Uji kanal mendesak", isi: "isi" });
    const k = await db.kirimanNotifikasi.findMany({ where: { tujuan: { in: ["budi@uji.polri.go.id", "0811000001"] } } });
    assert.deepEqual(k.map((x) => x.kanal).sort(), ["EMAIL", "EMAIL", "SMS"]);
    assert.ok((await prosesKiriman()) >= 3);
    const log = await readFile(path.join(direktoriPenyimpanan(), "outbox", "sms.log"), "utf8");
    assert.match(log, /0811000001\tUji kanal mendesak/);
    assert.equal(await db.kirimanNotifikasi.count({ where: { tujuan: "0811000001", status: "TERKIRIM" } }), 1);
  });

  await uji("Mode luring: data unduhan, sinkron idempoten, konflik duplikat/akses, paksa", async () => {
    const d = await dataLuring(penyidik);
    assert.ok(!d.perkara.some((x) => x.nomorLp.includes("/101/")), "perkara P-21 tidak diunduh untuk luring");
    const p101 = d.perkara.find((x) => x.nomorLp.includes("/103/"))!;
    assert.ok(p101 && p101.unsur.length);
    const pihak = p101.pihak[0].id, unsur = p101.unsur[0].unsur[0].id;
    const entri = { jalur: "PERISTIWA", waktuMulai: "2026-10-04T09:00", tempat: "Kantor korban", perbuatan: "Terlapor menghubungi korban lewat telepon menawarkan investasi kripto", pihakIds: [pihak], unsurIds: [unsur], sumber: [] };
    const draf = { kunci: "luring-uji-0000000001", jenis: "KRONOLOGIS", perkaraId: p101.id, dasar: d.diunduhPada, entri };
    const a = await terimaDraf(penyidik, draf);
    assert.equal(a.status, "DITERIMA");
    assert.equal((await terimaDraf(penyidik, draf)).status, "SUDAH", "kirim ulang tidak menggandakan");
    const b = await terimaDraf(penyidik, { ...draf, kunci: "luring-uji-0000000002", entri: { ...entri, waktuMulai: "2026-10-04T09:15" } });
    assert.equal(b.status, "KONFLIK");
    assert.match(b.alasan!, /duplikat/);
    assert.equal((await terimaDraf(penyidik, { ...draf, kunci: "luring-uji-0000000002", paksa: true, entri: { ...entri, waktuMulai: "2026-10-04T09:15" } })).status, "DITERIMA");
    assert.equal((await terimaDraf(penyidikUm, { ...draf, kunci: "luring-uji-0000000003" })).status, "KONFLIK", "perkara di luar kewenangan");
    const bap = { kunci: "luring-uji-0000000004", jenis: "BAP", perkaraId: p101.id, dasar: d.diunduhPada, bap: { jenisKode: "BAP_SAKSI", judul: "BAP lapangan", pihakId: pihak } };
    const isi = { nama: "bap.txt", isi: Buffer.from("BAP saksi di lapangan") };
    assert.equal((await terimaDraf(penyidik, bap, isi)).status, "DITERIMA");
    assert.equal((await terimaDraf(penyidik, { ...bap, kunci: "luring-uji-0000000005" }, isi)).status, "KONFLIK", "isi BAP identik");
    assert.equal((await terimaDraf(penyidik, { ...bap, kunci: "x" }, isi)).status, "DITOLAK");
    assert.ok(await db.auditLog.count({ where: { aksi: "LURING_DISINKRONKAN", penggunaId: penyidik.id } }) >= 3);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await tutupOcr(); await db.$disconnect(); });
