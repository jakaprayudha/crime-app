/**
 * Uji fase 6 (B-03 matriks unsur, B-04 checklist formil, US-07 kirim terkunci, B-07 PDF) &
 * fase 7 (goal, RTLS R-02/R-03/R-04, P-19 → RTLS B-08, notifikasi).
 * Dijalankan oleh `npm run uji` pada database & penyimpanan terpisah.
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import { db } from "../src/lib/db";
import { bacaBerkas, direktoriPenyimpanan, GalatIntegritas } from "../src/lib/penyimpanan";
import { hapusDokumen, periksaFormil, unggahDokumen, unggahVersiBaru } from "../src/lib/dokumen/layanan";
import { deteksiJenis } from "../src/lib/dokumen/deteksi";
import { ekstrakTeks, tutupOcr } from "../src/lib/dokumen/ocr";
import { simpanEntri } from "../src/lib/kronologis/layanan";
import { hitungMatriks, lepasBukti, tautkanBukti, unsurDiterapkan } from "../src/lib/berkas/matriks";
import { aturChecklistManual, periksaKelengkapan, statusFormil } from "../src/lib/berkas/kelengkapan";
import { susunPdfBerkas, teksAman } from "../src/lib/berkas/pdf";
import { catatP19, catatP21, kirimBerkas } from "../src/lib/berkas/pengiriman";
import {
  aturTargetP21, buatTindakan, daftarTindakan, isoTanggal, pindaiTenggat, putuskanTindakan, ringkasRtls, sisaHari,
  tautkanBuktiTindakan, ubahStatus, ubahTenggat, ubahTindakan,
} from "../src/lib/rtls/layanan";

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
const txt = (s: string) => ({ nama: "dok.txt", isi: Buffer.from(s) });

async function pdfTeks(baris: string[]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let h = 0; h < 2; h++) {
    const hal = pdf.addPage([600, 800]);
    baris.forEach((b, i) => hal.drawText(`${b} (hal ${h + 1})`, { x: 50, y: 740 - i * 24, size: 13, font }));
  }
  return { nama: "bap.pdf", isi: Buffer.from(await pdf.save()) };
}
function png() {
  const c = createCanvas(400, 200);
  const g = c.getContext("2d");
  g.fillStyle = "white"; g.fillRect(0, 0, 400, 200); g.fillStyle = "black"; g.fillText("Foto barang bukti", 20, 100);
  return { nama: "foto.png", isi: c.toBuffer("image/png") };
}

async function main() {
  const [penyidik, penyidik2, kanit, kasubdit, wassidik] = await Promise.all(["penyidik", "penyidik2", "kanit", "kasubdit", "wassidik"].map(pengguna));
  const p101 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } }, include: { pihak: true } });
  const id = p101.id;
  const pelapor = p101.pihak[0];
  const grup = await unsurDiterapkan(id);
  const unsur = grup.flatMap((g) => g.unsur);
  const dok: Record<string, string> = {};
  const unggah = async (kode: string, judul: string, berkas: { nama: string; isi: Buffer } = txt(`${judul} — isi`), ext: Record<string, unknown> = {}) => {
    const r = await unggahDokumen(penyidik, id, { jenisKode: kode, judul, nomorSurat: `${kode}/1/XII/2026`, tanggalDokumen: hari(0), ...ext }, berkas);
    dok[judul] = r.dokumenId;
    return r.dokumenId;
  };

  // ───────────── Fase 6 ─────────────

  await uji("data jenis dokumen: formil, alat bukti, wajib, pasangan termuat", async () => {
    const [bap, spKap, resume] = await Promise.all(["BAP_SAKSI", "SP_KAP", "RESUME"].map((kode) => db.jenisDokumen.findUniqueOrThrow({ where: { kode } })));
    assert.equal(bap.alatBukti, "KETERANGAN_SAKSI");
    assert.deepEqual(spKap.formil, ["TTD", "CAP", "TANGGAL", "NOMOR"]);
    assert.equal(spKap.pasangan, "BA_KAP");
    assert.ok(resume.wajibBerkas);
  });

  await uji("B-04 statusFormil: merah bila kurang, kuning bila tanggal/nomor dari OCR, hijau bila lengkap", async () => {
    const dasar = { ditandatangani: true, dicap: true, tanggalDokumen: new Date(), nomorSurat: "1", sumberTanggal: "MANUAL" as const, sumberNomor: "MANUAL" as const };
    assert.equal(statusFormil(dasar, ["TTD", "CAP", "TANGGAL", "NOMOR"]).warna, "hijau");
    const m = statusFormil({ ...dasar, dicap: false, nomorSurat: null }, ["TTD", "CAP", "TANGGAL", "NOMOR"]);
    assert.equal(m.warna, "merah");
    assert.deepEqual(m.kurang, ["cap", "nomor surat"]);
    assert.equal(statusFormil({ ...dasar, sumberTanggal: "OCR" }, ["TANGGAL"]).warna, "kuning");
    assert.equal(statusFormil({ ...dasar, dicap: false }, ["TTD", "TANGGAL"]).warna, "hijau", "cap tidak wajib untuk BAP");
  });

  await uji("US-07: berkas kosong tidak bisa dikirim (matriks kosong, dokumen wajib merah)", async () => {
    const k = await periksaKelengkapan(id);
    assert.equal(k.bolehKirim, false);
    assert.ok(k.penghalang.some((x) => /unsur/.test(x)));
    assert.ok(k.butir.some((b) => b.warna === "merah" && /Surat Perintah Penyidikan belum ada/.test(b.teks)));
    assert.ok(k.butir.filter((b) => b.manual).length === 2, "checklist tambahan room Tipidsiber (RM-03) tampil");
    await tolak(() => kirimBerkas(penyidik, id), /belum dapat dikirim/);
    assert.equal(await db.auditLog.count({ where: { aksi: "KIRIM_BERKAS_DITOLAK", objekId: id } }), 1);
  });

  await uji("B-03: tautkan alat bukti — hak unit, unsur pasal diterapkan, jenis alat bukti", async () => {
    await unggah("BAP_SAKSI", "BAP Saksi Wahyu", await pdfTeks(["BERITA ACARA PEMERIKSAAN SAKSI"]), { pihakId: pelapor.id });
    await unggah("BA_AKUISISI", "BA Akuisisi Ponsel");
    await unggah("LAINNYA", "Tangkapan layar Instagram", png());
    await tolak(() => tautkanBukti(penyidik2, id, { unsurId: unsur[0].id, dokumenId: dok["BAP Saksi Wahyu"] }), /tidak berwenang/);
    const unsurLain = await db.unsurPasal.findFirstOrThrow({ where: { id: { notIn: unsur.map((u) => u.id) } } });
    await tolak(() => tautkanBukti(penyidik, id, { unsurId: unsurLain.id, dokumenId: dok["BAP Saksi Wahyu"] }), /pasal yang diterapkan/);
    await tolak(() => tautkanBukti(penyidik, id, { unsurId: unsur[0].id, dokumenId: dok["Tangkapan layar Instagram"] }), /pilih jenis alat bukti/);
    await tautkanBukti(penyidik, id, { unsurId: unsur[0].id, dokumenId: dok["BAP Saksi Wahyu"], halaman: "3" });
    await tautkanBukti(penyidik, id, { unsurId: unsur[0].id, dokumenId: dok["Tangkapan layar Instagram"], jenis: "BUKTI_ELEKTRONIK" });
    const m = await hitungMatriks(id);
    const u0 = m.pasal[0].unsur[0];
    assert.equal(u0.jumlah, 2);
    assert.equal(u0.status, "hijau");
    assert.equal(m.lengkap, unsur.length === 1);
  });

  await uji("B-03: dua alat bukti satu jenis = kuning; dokumen dihapus tidak dihitung", async () => {
    const lain = await unggah("BAP_SAKSI", "BAP Saksi Tambahan", txt("BAP saksi tambahan"), { pihakId: pelapor.id });
    const b1 = await tautkanBukti(penyidik, id, { unsurId: unsur[1].id, dokumenId: dok["BAP Saksi Wahyu"] });
    await tautkanBukti(penyidik, id, { unsurId: unsur[1].id, dokumenId: lain });
    assert.equal((await hitungMatriks(id)).pasal[0].unsur[1].status, "kuning");
    await hapusDokumen(penyidik, lain, "Duplikat, salah unggah dokumen");
    const u1 = (await hitungMatriks(id)).pasal[0].unsur[1];
    assert.equal(u1.jumlah, 1);
    assert.equal(u1.status, "merah");
    await lepasBukti(penyidik, b1.id);
    assert.equal((await hitungMatriks(id)).pasal[0].unsur[1].jumlah, 0);
    assert.ok(await db.auditLog.count({ where: { aksi: "MATRIKS_BUKTI_DILEPAS", objekId: id } }));
  });

  await uji("B-03: saran alat bukti dari sumber kronologis yang tertaut unsur", async () => {
    await simpanEntri(penyidik, id, {
      jalur: "PERISTIWA", waktuMulai: "2026-10-03T14:00", tempat: "Jakarta Selatan", perbuatan: "Pelaku mempromosikan investasi kripto palsu di Instagram",
      pihakIds: [pelapor.id], unsurIds: [unsur[1].id], sumber: [{ dokumenId: dok["BA Akuisisi Ponsel"] }],
    });
    const u1 = (await hitungMatriks(id)).pasal[0].unsur[1];
    assert.deepEqual(u1.saran.map((s) => s.id), [dok["BA Akuisisi Ponsel"]]);
  });

  await uji("B-04: pasangan surat perintah ↔ berita acara; checklist room manual wajib alasan bila tidak relevan", async () => {
    await unggah("SP_SITA", "SP Sita Ponsel");
    let k = await periksaKelengkapan(id);
    assert.ok(k.butir.some((b) => b.warna === "merah" && /SP Sita|Surat Perintah Penyitaan tanpa Berita Acara Penyitaan/.test(b.teks)));
    await unggah("BA_SITA", "BA Sita Ponsel");
    k = await periksaKelengkapan(id);
    assert.ok(!k.butir.some((b) => /tanpa Berita Acara Penyitaan/.test(b.teks)));
    const [b1, b2] = k.butir.filter((b) => b.manual).map((b) => b.manual!.butir);
    await tolak(() => aturChecklistManual(penyidik, id, b2, "TIDAK_RELEVAN", "tidak"), /tidak relevan/);
    await tolak(() => aturChecklistManual(penyidik, id, "Butir karangan", "TERPENUHI", ""), /tidak dikenal/);
    await tolak(() => aturChecklistManual(kasubdit, id, b1, "TERPENUHI", ""), /tidak berwenang/);
    await aturChecklistManual(penyidik, id, b1, "TERPENUHI", "Lihat BA akuisisi");
    await aturChecklistManual(penyidik, id, b2, "TIDAK_RELEVAN", "Tidak ada perangkat yang diakuisisi selain ponsel");
    k = await periksaKelengkapan(id);
    assert.ok(k.butir.filter((b) => b.manual).every((b) => b.warna === "hijau"));
  });

  await uji("US-07: lengkapi dokumen wajib, formil, dan matriks → tombol kirim terbuka", async () => {
    for (const [kode, judul] of [["LP", "Laporan Polisi 101"], ["SPRINDIK", "Sprindik 101"], ["SPDP", "SPDP 101"], ["TANDA_TERIMA_SPDP", "Tanda terima SPDP"], ["RESUME", "Resume penyidik"]])
      await unggah(kode, judul);
    let k = await periksaKelengkapan(id);
    assert.ok(k.butir.some((b) => b.kelompok === "Formil dokumen" && b.warna === "merah"), "tanda tangan & cap belum diperiksa → merah");
    for (const d of await db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" } })) await periksaFormil(penyidik, d.id, { ditandatangani: true, dicap: true, cocokkanOcr: true });
    for (const u of unsur) {
      await tautkanBukti(penyidik, id, { unsurId: u.id, dokumenId: dok["BAP Saksi Wahyu"] });
      await tautkanBukti(penyidik, id, { unsurId: u.id, dokumenId: dok["BA Akuisisi Ponsel"] });
    }
    k = await periksaKelengkapan(id);
    assert.deepEqual(k.penghalang, []);
    assert.equal(k.bolehKirim, true);
    assert.ok(k.matriks.lengkap);
  });

  await uji("B-04: unggah versi baru mereset tanda tangan & cap → kirim terkunci lagi", async () => {
    await unggahVersiBaru(penyidik, dok["Sprindik 101"], "Perbaikan nomor surat", txt("Sprindik revisi"));
    const d = await db.dokumen.findUniqueOrThrow({ where: { id: dok["Sprindik 101"] } });
    assert.equal(d.ditandatangani, false);
    assert.equal((await periksaKelengkapan(id)).bolehKirim, false);
    await periksaFormil(penyidik, d.id, { ditandatangani: true, dicap: true, cocokkanOcr: false });
    assert.equal((await periksaKelengkapan(id)).bolehKirim, true);
  });

  await uji("B-07: PDF berkas — sampul, daftar isi, urutan bagian, nomor halaman", async () => {
    const pdf = await susunPdfBerkas(id, { olehNama: penyidik.nama });
    const doc = await PDFDocument.load(pdf.isi);
    assert.equal(doc.getPageCount(), pdf.halaman);
    const teks = (await ekstrakTeks(pdf.isi, deteksiJenis(pdf.isi, "b.pdf")!)).teks;
    assert.match(teks, /BERKAS PERKARA/);
    assert.match(teks, /DAFTAR ISI/);
    assert.match(teks, new RegExp(`Halaman 1 dari ${pdf.halaman}`));
    assert.match(teks, new RegExp(`Halaman ${pdf.halaman} dari ${pdf.halaman}`));
    assert.match(teks, /BERITA ACARA PEMERIKSAAN SAKSI \(hal 2\)/, "halaman PDF sumber ikut tergabung");
    assert.match(teks, /MATRIKS UNSUR/);
    const urut = ["2. Laporan polisi", "3. Surat perintah", "4. Kronologis", "5. BAP", "9. Resume", "10. Riwayat P-19"].map((x) => pdf.daftar.findIndex((d) => d.judul.startsWith(x)));
    assert.deepEqual([...urut].sort((a, b) => a - b), urut, "bagian berurutan sesuai template");
    const lp = pdf.daftar.find((d) => d.judul.startsWith("Laporan Polisi 101"))!;
    const sp = pdf.daftar.find((d) => d.judul.startsWith("Sprindik 101"))!;
    assert.ok(lp.halaman! > 2 && sp.halaman! > lp.halaman!, "nomor halaman daftar isi naik berurutan");
    assert.equal(pdf.daftar.find((d) => d.judul.startsWith("8. Hasil gelar"))!.halaman, null, "bagian kosong tanpa nomor halaman");
    assert.equal(teksAman("≥ 2 “saksi” → ✓ 📍"), ">= 2 “saksi” -> v ");
  });

  await uji("B-07: file rusak di disk membatalkan ekspor PDF (integritas)", async () => {
    const v = await db.dokumenVersi.findFirstOrThrow({ where: { dokumenId: dok["Laporan Polisi 101"] } });
    const lokasi = path.join(direktoriPenyimpanan(), v.sha256.slice(0, 2), v.sha256.slice(2, 4), `${v.sha256}.bpf`);
    const asli = await readFile(lokasi);
    const rusak = Buffer.from(asli); rusak[40] ^= 0xff;
    await writeFile(lokasi, rusak);
    try {
      await assert.rejects(() => susunPdfBerkas(id, { olehNama: "uji" }), GalatIntegritas);
    } finally {
      await writeFile(lokasi, asli);
    }
  });

  let kirimId = "";
  await uji("US-07: kirim berkas — hanya unit pemilik; PDF tersimpan utuh; tidak bisa dikirim dua kali", async () => {
    await tolak(() => kirimBerkas(penyidik2, id), /tidak berwenang/);
    const k = await kirimBerkas(penyidik, id);
    kirimId = k.id;
    assert.equal(k.ke, 1);
    const isi = await bacaBerkas(k.kunciPenyimpanan, k.sha256);
    assert.equal((await PDFDocument.load(isi)).getPageCount(), k.halaman);
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id } })).status, "BERKAS_DIKIRIM");
    await tolak(() => kirimBerkas(penyidik, id), /Status perkara/);
    assert.equal(await db.auditLog.count({ where: { aksi: "BERKAS_DIKIRIM", objekId: id } }), 1);
    assert.equal(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "BERKAS_DIKIRIM" } }), 1, "atasan diberi tahu");
  });

  // ───────────── Fase 7 ─────────────

  await uji("Goal perkara: target P-21 wajib di masa depan; perubahan wajib alasan", async () => {
    await tolak(() => aturTargetP21(penyidik, id, hari(-1), ""), /masa lalu/);
    await aturTargetP21(penyidik, id, hari(90), "");
    await tolak(() => aturTargetP21(penyidik, id, hari(60), ""), /alasan/);
    await aturTargetP21(kanit, id, hari(60), "Arahan Kasubdit: percepat penyelesaian");
    await tolak(() => aturTargetP21(wassidik, id, hari(30), "Wassidik mencoba mengubah"), /tidak berwenang/);
    assert.equal(isoTanggal((await db.perkara.findUniqueOrThrow({ where: { id } })).targetP21!), hari(60));
  });

  await uji("B-08: P-19 dicatat → setiap petunjuk jadi RTLS wajib, kirim ulang terkunci", async () => {
    await tolak(() => catatP19(penyidik, id, { nomorSurat: "B-19/1", tanggal: hari(1), petunjuk: "Periksa saksi ahli" }), /masa depan/);
    await tolak(() => catatP19(penyidik, id, { nomorSurat: "B-19/1", tanggal: hari(0), petunjuk: "  \n " }), /minimal satu petunjuk/);
    const r = await catatP19(penyidik, id, { nomorSurat: "B-19/1/XII/2026", tanggal: hari(0), petunjuk: "1. Lengkapi keterangan ahli ITE\n2) Sita rekening penampung dana" });
    assert.equal(r.petunjuk.length, 2);
    assert.equal(r.petunjuk[1].teks, "Sita rekening penampung dana");
    const t = await db.tindakanRtls.findMany({ where: { perkaraId: id, sumber: "P19" }, orderBy: { nomor: "asc" } });
    assert.equal(t.length, 2);
    assert.ok(t.every((x) => x.persetujuan === "MENUNGGU" && x.pjId === penyidik.id));
    assert.equal(sisaHari(t[0].tenggat), 14);
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id } })).status, "P19");
    assert.equal((await db.pengirimanBerkas.findUniqueOrThrow({ where: { id: kirimId } })).hasil, "P19");
    const k = await periksaKelengkapan(id);
    assert.ok(k.butir.some((b) => b.warna === "merah" && /2 petunjuk P-19 belum dipenuhi/.test(b.teks)));
    assert.equal(k.bolehKirim, false);
    assert.equal(await db.notifikasi.count({ where: { jenis: "P19_MASUK", penggunaId: { in: [penyidik.id, kanit.id, kasubdit.id] } } }), 3);
    await tolak(() => catatP21(penyidik, id, { nomorSurat: "B-21/1", tanggal: hari(0) }), /menunggu tanggapan/);
  });

  let t1 = "";
  await uji("R-02: tindakan baru menunggu persetujuan; validasi PJ, unsur, tenggat ≤ goal", async () => {
    const dasar = { tindakan: "Periksa saksi pemilik rekening penampung", sumber: "MATRIKS_UNSUR", unsurIds: [unsur[0].id], pjId: penyidik.id, tenggat: hari(10) };
    await tolak(() => buatTindakan(penyidik, id, { ...dasar, tenggat: hari(-2) }), /masa lalu/);
    await tolak(() => buatTindakan(penyidik, id, { ...dasar, tenggat: hari(61) }), /melewati goal perkara/);
    await tolak(() => buatTindakan(penyidik, id, { ...dasar, pjId: penyidik2.id }), /unit pemilik/);
    await tolak(() => buatTindakan(penyidik, id, { ...dasar, sumber: "P19" }), /pencatatan P-19/);
    await tolak(() => buatTindakan(kasubdit, id, dasar), /tidak berwenang/);
    const t = await buatTindakan(penyidik, id, dasar);
    t1 = t.id;
    assert.equal(t.nomor, 3, "melanjutkan nomor setelah 2 tindakan P-19");
    assert.equal(t.persetujuan, "MENUNGGU");
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "RTLS_PERSETUJUAN" } }));
    await tolak(() => ubahStatus(penyidik, t1, "BERJALAN", ""), /belum aktif/);
  });

  await uji("R-02: hanya atasan yang menyetujui; pembuat tidak bisa menyetujui sendiri; tolak wajib alasan", async () => {
    await tolak(() => putuskanTindakan(penyidik, [t1], true, ""), /tidak berwenang/);
    await tolak(() => putuskanTindakan(wassidik, [t1], true, ""), /tidak berwenang/);
    await tolak(() => putuskanTindakan(kanit, [t1], false, "kurang"), /Alasan penolakan/);
    await putuskanTindakan(kanit, [t1], false, "Sebutkan nama saksi secara spesifik");
    await ubahTindakan(penyidik, t1, { tindakan: "Periksa saksi Andi pemilik rekening penampung", sumber: "MATRIKS_UNSUR", unsurIds: [unsur[0].id], pjId: penyidik.id, tenggat: hari(10) });
    assert.equal((await db.tindakanRtls.findUniqueOrThrow({ where: { id: t1 } })).persetujuan, "MENUNGGU");
    await putuskanTindakan(kanit, [t1], true, "");
    await tolak(() => putuskanTindakan(kanit, [t1], true, ""), /tidak sedang menunggu/);
    await tolak(() => ubahTindakan(penyidik, t1, { tindakan: "Ubah setelah disetujui", sumber: "LAINNYA", unsurIds: [], pjId: penyidik.id, tenggat: hari(5) }), /sudah disetujui/);
    // Kanit mengajukan → Kanit tidak boleh menyetujui; Kasubdit boleh
    const tk = await buatTindakan(kanit, id, { tindakan: "Gelar perkara internal unit", sumber: "GELAR", unsurIds: [], pjId: kanit.id, tenggat: hari(7) });
    await tolak(() => putuskanTindakan(kanit, [tk.id], true, ""), /ajukan sendiri/);
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kasubdit.id, jenis: "RTLS_PERSETUJUAN" } }), "persetujuan Kanit diarahkan ke Kasubdit");
    const p19 = await db.tindakanRtls.findMany({ where: { perkaraId: id, sumber: "P19" } });
    await putuskanTindakan(kasubdit, [tk.id, ...p19.map((x) => x.id)], true, "Lanjutkan");
    assert.equal(await db.tindakanRtls.count({ where: { perkaraId: id, persetujuan: "DISETUJUI" } }), 4);
  });

  await uji("R-03: Selesai wajib dokumen bukti; Terhambat wajib catatan; bukti dihapus → dibuka kembali", async () => {
    await tolak(() => ubahStatus(penyidik, t1, "SELESAI", ""), /dokumen bukti/);
    await tolak(() => ubahStatus(penyidik, t1, "TERHAMBAT", ""), /hambatannya/);
    await ubahStatus(penyidik, t1, "TERHAMBAT", "Saksi berada di luar kota sampai minggu depan");
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "RTLS_TERHAMBAT" } }));
    const bap = await unggah("BAP_SAKSI", "BAP Saksi Andi", txt("BAP Andi"), { pihakId: pelapor.id });
    await tolak(() => tautkanBuktiTindakan(penyidik2, t1, bap), /tidak berwenang/);
    await tautkanBuktiTindakan(penyidik, t1, bap);
    await ubahStatus(penyidik, t1, "SELESAI", "");
    const s = await db.tindakanRtls.findUniqueOrThrow({ where: { id: t1 } });
    assert.equal(s.status, "SELESAI");
    assert.ok(s.selesaiPada);
    await hapusDokumen(penyidik, bap, "Salah unggah, bukan BAP yang benar");
    const b = await db.tindakanRtls.findUniqueOrThrow({ where: { id: t1 } });
    assert.equal(b.status, "BERJALAN");
    assert.ok(await db.notifikasi.count({ where: { penggunaId: penyidik.id, jenis: "RTLS_DIBUKA_KEMBALI" } }));
  });

  await uji("R-02: ubah tenggat wajib alasan, tercatat di riwayat & audit, PJ/atasan diberi tahu", async () => {
    await tolak(() => ubahTenggat(penyidik, t1, hari(12), ""), /alasan/);
    await tolak(() => ubahTenggat(penyidik, t1, hari(70), "Saksi baru bisa diperiksa"), /melewati goal/);
    await ubahTenggat(penyidik, t1, hari(12), "Saksi berada di luar kota");
    const r = await db.riwayatTenggatRtls.findMany({ where: { tindakanId: t1 } });
    assert.equal(r.length, 1);
    assert.equal(isoTanggal(r[0].ke), hari(12));
    assert.equal(await db.auditLog.count({ where: { aksi: "RTLS_TENGGAT_DIUBAH", objekId: id } }), 1);
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "RTLS_TENGGAT" } }));
    await ubahTenggat(kasubdit, t1, hari(11), "Arahan Kasubdit: percepat pemeriksaan");
  });

  await uji("R-04: peringatan H-7/H-3/H-1 & lewat tenggat — sekali per ambang, ke PJ dan atasan", async () => {
    const t = await buatTindakan(penyidik, id, { tindakan: "Minta data pelanggan ke penyedia platform", sumber: "LAINNYA", unsurIds: [], pjId: penyidik.id, tenggat: hari(2) });
    await putuskanTindakan(kanit, [t.id], true, "");
    const hitung = (judul: string) => db.notifikasi.count({ where: { jenis: "RTLS_TENGGAT_DEKAT", judul: { contains: judul } } });
    await pindaiTenggat();
    assert.equal(await hitung(`H-3: tenggat RTLS #${t.nomor}`), 2, "PJ + Kanit");
    await pindaiTenggat();
    assert.equal(await hitung(`H-3: tenggat RTLS #${t.nomor}`), 2, "tidak ganda");
    await pindaiTenggat(new Date(Date.now() + 1 * 86_400_000));
    assert.equal(await hitung(`H-1: tenggat RTLS #${t.nomor}`), 2);
    await pindaiTenggat(new Date(Date.now() + 3 * 86_400_000));
    assert.equal(await hitung(`RTLS #${t.nomor} lewat tenggat`), 2);
    const n = await db.notifikasi.findFirstOrThrow({ where: { judul: { contains: `RTLS #${t.nomor} lewat` } } });
    assert.doesNotMatch(n.judul + n.isi, /Wahyu/, "notifikasi tidak memuat nama pihak");
    const r = ringkasRtls(await daftarTindakan(id), new Date(Date.now() + 3 * 86_400_000));
    assert.ok(r.lewat >= 1);
  });

  await uji("B-08 → kirim ulang → P-21: petunjuk dipenuhi dengan bukti, berkas Tahap I ke-2, perkara P-21", async () => {
    const pemenuhan = await unggah("PEMENUHAN_P19", "Pemenuhan petunjuk P-19");
    await periksaFormil(penyidik, pemenuhan, { ditandatangani: true, dicap: true, cocokkanOcr: false });
    for (const t of await db.tindakanRtls.findMany({ where: { perkaraId: id, sumber: "P19" } })) {
      await tautkanBuktiTindakan(penyidik, t.id, pemenuhan);
      await ubahStatus(penyidik, t.id, "SELESAI", "");
    }
    const k = await periksaKelengkapan(id);
    assert.deepEqual(k.penghalang, []);
    const kirim2 = await kirimBerkas(penyidik, id);
    assert.equal(kirim2.ke, 2);
    await catatP21(penyidik, id, { nomorSurat: "B-21/1/XII/2026", tanggal: hari(0) });
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id } })).status, "P21");
    assert.equal((await db.pengirimanBerkas.findUniqueOrThrow({ where: { id: kirim2.id } })).hasil, "P21");
    await tolak(() => catatP21(penyidik, id, { nomorSurat: "B-21/2", tanggal: hari(0) }), /menunggu tanggapan/);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await tutupOcr(); await db.$disconnect(); });
