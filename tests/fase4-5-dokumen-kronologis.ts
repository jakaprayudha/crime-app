/**
 * Uji fase 4 (dokumen: unggah, versi, hash, enkripsi, OCR, audit) & fase 5 (kronologis K-01, K-03, K-04, K-05, K-06).
 * Dijalankan oleh `npm run uji` pada database & penyimpanan terpisah.
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { db } from "../src/lib/db";
import { bacaBerkas, direktoriPenyimpanan, GalatIntegritas, simpanBerkas } from "../src/lib/penyimpanan";
import { deteksiJenis } from "../src/lib/dokumen/deteksi";
import { ekstrakNomor, ekstrakTanggal } from "../src/lib/dokumen/ekstrak";
import { bacaVersi, hakDokumen, hapusDokumen, prosesOcrVersi, ubahMetadata, unggahDokumen, unggahVersiBaru } from "../src/lib/dokumen/layanan";
import { tutupOcr } from "../src/lib/dokumen/ocr";
import { daftarEntri, ekspor, hapusEntri, simpanEntri, tandaiBertentangan, unsurPerkara } from "../src/lib/kronologis/layanan";
import { buatPerkara, ubahPerkara } from "../src/lib/perkara/simpan";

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

// ── Fixture file ──
async function pdfTeks(baris: string[]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const hal = pdf.addPage([600, 800]);
  baris.forEach((b, i) => hal.drawText(b, { x: 50, y: 740 - i * 24, size: 13, font }));
  return Buffer.from(await pdf.save());
}
function pngTeks(baris: string[]) {
  const c = createCanvas(1400, 120 + baris.length * 80);
  const g = c.getContext("2d");
  g.fillStyle = "white"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "black"; g.font = "44px sans-serif";
  baris.forEach((b, i) => g.fillText(b, 60, 100 + i * 80));
  return c.toBuffer("image/png");
}
async function pdfPindaian(baris: string[]) {
  const png = pngTeks(baris);
  const pdf = await PDFDocument.create();
  const img = await pdf.embedPng(png);
  pdf.addPage([img.width / 2, img.height / 2]).drawImage(img, { x: 0, y: 0, width: img.width / 2, height: img.height / 2 });
  return Buffer.from(await pdf.save());
}

async function main() {
  const penyidikUm = await pengguna("penyidik-um");
  const p106 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/106/" } } });

  // ───────────── Fase 4: penyimpanan & integritas ─────────────
  await uji("Penyimpanan: terenkripsi di disk, berbasis isi (dedup), terbaca utuh", async () => {
    const isi = Buffer.from("RAHASIA PERKARA — isi uji penyimpanan " + Date.now());
    const a = await simpanBerkas(isi);
    const b = await simpanBerkas(isi);
    assert.equal(a.kunci, b.kunci);
    const mentah = await readFile(path.join(direktoriPenyimpanan(), a.kunci.slice(0, 2), a.kunci.slice(2, 4), `${a.kunci}.bpf`));
    assert.ok(!mentah.includes(Buffer.from("RAHASIA PERKARA")));
    assert.deepEqual(await bacaBerkas(a.kunci, a.sha256), isi);
  });

  await uji("Integritas: file yang diubah di disk ditolak (GalatIntegritas)", async () => {
    const a = await simpanBerkas(Buffer.from("isi asli untuk uji perusakan " + Date.now()));
    const f = path.join(direktoriPenyimpanan(), a.kunci.slice(0, 2), a.kunci.slice(2, 4), `${a.kunci}.bpf`);
    const asli = await readFile(f);
    const rusak = Buffer.from(asli); rusak[rusak.length - 1] ^= 0xff;
    await writeFile(f, rusak);
    await assert.rejects(() => bacaBerkas(a.kunci, a.sha256), GalatIntegritas);
    await writeFile(f, asli);
    await assert.rejects(() => bacaBerkas(a.kunci, "0".repeat(64)), GalatIntegritas);
  });

  await uji("Deteksi jenis dari isi: tolak EXE/HTML yang menyamar; terima PDF/PNG/TXT", async () => {
    assert.equal(deteksiJenis(Buffer.from("MZ\x90\x00binary"), "surat.pdf"), null);
    assert.equal(deteksiJenis(Buffer.from("<html><script>alert(1)</script>"), "surat.pdf"), null);
    assert.equal(deteksiJenis(Buffer.from("<script>alert(1)</script>"), "catatan.txt"), null);
    assert.equal(deteksiJenis(Buffer.from("PK\x03\x04bukan-office"), "x.docx"), null);
    assert.equal(deteksiJenis(await pdfTeks(["a"]), "apa.bin")?.mime, "application/pdf");
    assert.equal(deteksiJenis(pngTeks(["a"]), "foto.png")?.mime, "image/png");
    assert.equal(deteksiJenis(Buffer.from("catatan biasa"), "c.txt")?.ocr, "TEKS");
  });

  await uji("Ekstraksi tanggal & nomor dari teks surat", async () => {
    assert.equal(ekstrakTanggal("....\nJakarta, 3 Oktober 2026\nPENYIDIK")?.toISOString(), "2026-10-02T17:00:00.000Z");
    assert.equal(ekstrakTanggal("dibuat tanggal 31 Februari 2026"), null);
    assert.equal(ekstrakTanggal("pada 05-11-2026")?.toISOString(), "2026-11-04T17:00:00.000Z");
    assert.equal(ekstrakNomor("Nomor : SP.Sidik/12/X/2026/Dittipidum."), "SP.Sidik/12/X/2026/Dittipidum");
  });

  // ───────────── Fase 4: unggah, OCR, versi ─────────────
  let sprindikId = "";
  await uji("Unggah PDF bertext-layer → v1 + SHA-256; OCR mengisi nomor & tanggal (ditandai OCR); K-06 entri penanganan otomatis", async () => {
    const isi = await pdfTeks(["SURAT PERINTAH PENYIDIKAN", "Nomor: SP.Sidik/77/XII/2025/Dittipidum", "Jakarta, 22 Desember 2025"]);
    const r = await unggahDokumen(penyidikUm, p106.id, { jenisKode: "SPRINDIK", judul: "Sprindik pencurian" }, { nama: "sprindik.pdf", isi });
    sprindikId = r.dokumenId;
    const v = await db.dokumenVersi.findUniqueOrThrow({ where: { id: r.versiId } });
    assert.equal(v.versi, 1);
    assert.equal(v.sha256, (await simpanBerkas(isi)).sha256);
    assert.equal(v.statusOcr, "MENUNGGU");
    assert.equal(await db.auditLog.count({ where: { aksi: "DOKUMEN_DIUNGGAH", objekId: r.dokumenId } }), 1);
    assert.equal(await prosesOcrVersi(r.versiId), "SELESAI");
    assert.equal(await prosesOcrVersi(r.versiId), null); // klaim ganda tidak memproses dua kali
    const d = await db.dokumen.findUniqueOrThrow({ where: { id: r.dokumenId }, include: { entriOtomatis: true, versi: true } });
    assert.match(d.versi[0].teksOcr!, /PERINTAH PENYIDIKAN/);
    assert.equal(d.nomorSurat, "SP.Sidik/77/XII/2025/Dittipidum");
    assert.equal(d.sumberTanggal, "OCR");
    assert.equal(d.entriOtomatis?.jalur, "PENANGANAN");
    assert.equal(d.entriOtomatis?.perbuatan, "Diterbitkan Surat Perintah Penyidikan Nomor SP.Sidik/77/XII/2025/Dittipidum");
    assert.equal(d.entriOtomatis?.keyakinan, "SATU_SUMBER");
    assert.equal(d.entriOtomatis?.perkiraan, true); // tanggal dari OCR
  });

  await uji("OCR PDF hasil pindaian (tanpa text layer) dan gambar PNG", async () => {
    const scan = await unggahDokumen(penyidikUm, p106.id, { jenisKode: "BA_DAH", judul: "BA penggeledahan rumah", tanggalDokumen: "2025-12-23" }, { nama: "scan.pdf", isi: await pdfPindaian(["BERITA ACARA PENGGELEDAHAN", "Rumah tersangka di Bogor"]) });
    assert.equal(await prosesOcrVersi(scan.versiId), "SELESAI");
    const v1 = await db.dokumenVersi.findUniqueOrThrow({ where: { id: scan.versiId } });
    assert.match(v1.teksOcr!, /PENGGELEDAHAN/);
    assert.match(v1.catatanOcr!, /pindaian di-OCR/);
    const foto = await unggahDokumen(penyidikUm, p106.id, { jenisKode: "LAINNYA", judul: "Foto catatan" }, { nama: "foto.png", isi: pngTeks(["CATATAN BARANG HILANG", "LAPTOP DAN PERHIASAN"]) });
    assert.equal(await prosesOcrVersi(foto.versiId), "SELESAI");
    assert.match((await db.dokumenVersi.findUniqueOrThrow({ where: { id: foto.versiId } })).teksOcr!, /LAPTOP/);
  });

  await uji("Versi baru: catatan wajib, isi identik ditolak, versi lama tetap tersimpan & terbaca", async () => {
    const lama = await db.dokumenVersi.findFirstOrThrow({ where: { dokumenId: sprindikId, versi: 1 } });
    const isiLama = (await bacaVersi(penyidikUm, lama.id))!.isi;
    await tolak(() => unggahVersiBaru(penyidikUm, sprindikId, "", { nama: "s.pdf", isi: isiLama }), /Catatan perubahan/);
    await tolak(() => unggahVersiBaru(penyidikUm, sprindikId, "unggah ulang", { nama: "s.pdf", isi: isiLama }), /sama persis/);
    const isiBaru = await pdfTeks(["SURAT PERINTAH PENYIDIKAN (perbaikan)", "Nomor: SP.Sidik/77/XII/2025/Dittipidum"]);
    const r = await unggahVersiBaru(penyidikUm, sprindikId, "Perbaikan redaksi", { nama: "s2.pdf", isi: isiBaru });
    assert.equal(r.versi, 2);
    assert.deepEqual((await bacaVersi(penyidikUm, lama.id))!.isi, isiLama);
    assert.equal(await db.auditLog.count({ where: { aksi: "DOKUMEN_VERSI_BARU", objekId: sprindikId } }), 1);
  });

  await uji("Hak akses dokumen: unit lain tidak bisa unggah; Mindik hanya daftar isi; Wassidik bisa membaca", async () => {
    await tolak(async () => unggahDokumen(await pengguna("penyidik"), p106.id, { jenisKode: "LAINNYA", judul: "Coba" }, { nama: "a.txt", isi: Buffer.from("halo") }), /tidak berwenang/);
    const v = await db.dokumenVersi.findFirstOrThrow({ where: { dokumenId: sprindikId } });
    const mindikUm = await pengguna("mindik"); // Mindik Tipidsiber: perkara 106 di luar cakupan
    assert.equal(await bacaVersi(mindikUm, v.id), null);
    const p101 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } } });
    const h = await hakDokumen(mindikUm, p101.id);
    assert.deepEqual([!!h.perkara, h.lihatIsi, h.ubah], [true, false, false]);
    assert.ok(await bacaVersi(await pengguna("wassidik"), v.id));
  });

  await uji("Validasi unggah: jenis wajib-pihak, file palsu, batas ukuran", async () => {
    await tolak(() => unggahDokumen(penyidikUm, p106.id, { jenisKode: "BAP_SAKSI", judul: "BAP tanpa pihak" }, { nama: "a.txt", isi: Buffer.from("isi") }), /wajib menyebut pihak/);
    await tolak(() => unggahDokumen(penyidikUm, p106.id, { jenisKode: "LAINNYA", judul: "Palsu" }, { nama: "a.pdf", isi: Buffer.from("MZ\x90 bukan pdf") }), /tidak didukung/);
    process.env.UKURAN_MAKS_MB = "0.0001";
    await tolak(() => unggahDokumen(penyidikUm, p106.id, { jenisKode: "LAINNYA", judul: "Besar" }, { nama: "a.txt", isi: Buffer.alloc(500, 65) }), /melebihi batas/);
    delete process.env.UKURAN_MAKS_MB;
  });

  await uji("Ubah metadata: tanggal manual menggantikan OCR, entri otomatis ikut, perubahan diaudit", async () => {
    await ubahMetadata(penyidikUm, sprindikId, { jenisKode: "SPRINDIK", judul: "Sprindik pencurian", nomorSurat: "SP.Sidik/77/XII/2025/Dittipidum", tanggalDokumen: "2025-12-21" });
    const d = await db.dokumen.findUniqueOrThrow({ where: { id: sprindikId }, include: { entriOtomatis: true } });
    assert.equal(d.sumberTanggal, "MANUAL");
    assert.equal(d.entriOtomatis?.waktuMulai.toISOString(), "2025-12-20T17:00:00.000Z");
    assert.equal(d.entriOtomatis?.perkiraan, false);
    const a = await db.auditLog.findFirstOrThrow({ where: { aksi: "DOKUMEN_METADATA_DIUBAH", objekId: sprindikId } });
    assert.ok(JSON.stringify(a.detail).includes("tanggalDokumen"));
  });

  // ───────────── Fase 5: kronologis ─────────────
  const pihak = await db.pihak.findMany({ where: { perkaraId: p106.id } });
  const unsur = (await unsurPerkara(p106.id)).flatMap((g) => g.unsur);
  const bap = await unggahDokumen(penyidikUm, p106.id, { jenisKode: "BAP_SAKSI", judul: "BAP Saksi Lestari", pihakId: pihak[0].id, tanggalDokumen: "2025-12-22" }, { nama: "bap.txt", isi: Buffer.from("BAP saksi: pintu belakang dirusak sekitar pukul 01.00") });
  const visum = await unggahDokumen(penyidikUm, p106.id, { jenisKode: "LAINNYA", judul: "Foto TKP" }, { nama: "tkp.txt", isi: Buffer.from("Foto kunci rusak di pintu belakang") });
  const dasar = { jalur: "PERISTIWA", waktuMulai: "2025-12-20T01:00", tempat: "Rumah korban, Jakarta Selatan", perbuatan: "Pelaku merusak kunci pintu belakang dan masuk ke rumah korban", pihakIds: [pihak[0].id], unsurIds: [unsur[0].id] };

  await uji("Validasi entri peristiwa: tempat, pihak, unsur wajib; unsur/sumber harus milik perkara", async () => {
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, tempat: "" }), /tempat/);
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, pihakIds: [] }), /pihak/);
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, unsurIds: [] }), /unsur/);
    const unsurLain = await db.unsurPasal.findFirstOrThrow({ where: { id: { notIn: unsur.map((u) => u.id) } } });
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, unsurIds: [unsurLain.id] }), /pasal yang disangkakan/);
    const dokLain = await db.dokumen.create({ data: { perkaraId: (await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } } })).id, jenisKode: "LAINNYA", judul: "x", dibuatOlehId: penyidikUm.id } });
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, sumber: [{ dokumenId: dokLain.id }] }), /dokumen aktif di berkas perkara ini/);
    await tolak(async () => simpanEntri(await pengguna("penyidik"), p106.id, dasar), /tidak berwenang/);
  });

  let entriId = "";
  await uji("K-01: tanpa sumber = belum didukung; 1 dokumen = satu sumber; 2 dokumen = dikonfirmasi; tanda bertentangan", async () => {
    const r = await simpanEntri(penyidikUm, p106.id, dasar);
    entriId = r.entriId;
    assert.equal(r.keyakinan, "BELUM_DIDUKUNG");
    assert.equal((await simpanEntri(penyidikUm, p106.id, { ...dasar, sumber: [{ dokumenId: bap.dokumenId, halaman: "2" }] }, entriId)).keyakinan, "SATU_SUMBER");
    assert.equal((await simpanEntri(penyidikUm, p106.id, { ...dasar, sumber: [{ dokumenId: bap.dokumenId, halaman: "2" }, { dokumenId: visum.dokumenId }] }, entriId)).keyakinan, "DIKONFIRMASI");
    await tolak(() => tandaiBertentangan(penyidikUm, entriId, true, "x"), /min\. 10/);
    assert.equal(await tandaiBertentangan(penyidikUm, entriId, true, "Saksi lain menyebut pukul 03.00"), "BERTENTANGAN");
    assert.equal(await tandaiBertentangan(penyidikUm, entriId, false, ""), "DIKONFIRMASI");
  });

  await uji("Dokumen sumber dihapus → keyakinan entri turun; entri otomatis dokumen itu hilang", async () => {
    await tolak(() => hapusDokumen(penyidikUm, visum.dokumenId, "singkat"), /Alasan/);
    await hapusDokumen(penyidikUm, visum.dokumenId, "Foto salah perkara, diganti");
    assert.equal((await db.entriKronologis.findUniqueOrThrow({ where: { id: entriId } })).keyakinan, "SATU_SUMBER");
    const bapEntri = await db.entriKronologis.findUniqueOrThrow({ where: { dokumenAsalId: bap.dokumenId } });
    await hapusDokumen(penyidikUm, bap.dokumenId, "BAP diganti dengan versi bertanda tangan");
    assert.equal(await db.entriKronologis.count({ where: { id: bapEntri.id } }), 0);
    assert.equal((await db.entriKronologis.findUniqueOrThrow({ where: { id: entriId } })).keyakinan, "BELUM_DIDUKUNG");
    assert.equal((await db.dokumen.findUniqueOrThrow({ where: { id: bap.dokumenId } })).status, "DIHAPUS"); // tidak hilang permanen
  });

  await uji("Entri otomatis tidak bisa diubah/dihapus manual", async () => {
    const oto = await db.entriKronologis.findUniqueOrThrow({ where: { dokumenAsalId: sprindikId } });
    await tolak(() => simpanEntri(penyidikUm, p106.id, { ...dasar, jalur: "PENANGANAN" }, oto.id), /otomatis/);
    await tolak(() => hapusEntri(penyidikUm, oto.id), /otomatis/);
  });

  await uji("K-03: tempus dari kronologis → rezim berubah → pasal wajib ditinjau; formulir tidak bisa menimpa tempus", async () => {
    const pasal476 = (await db.pasal.findUniqueOrThrow({ where: { uuKode_nomor: { uuKode: "KUHP_BARU", nomor: "476" } } })).id;
    const dasarPerkara = {
      nomorLp: "UJI-F45/1", tanggalLp: "2026-12-01", judul: "Pencurian uji kronologis", uraian: "Pencurian barang di rumah korban oleh orang tak dikenal pada malam hari.",
      tempusMulai: "2026-11-20T22:00", locusAlamat: "Jl. Uji", locusKota: "Jakarta", locusProvinsi: "DKI Jakarta",
      pasal: [{ pasalId: pasal476 }], pihak: [{ kunci: "a", peran: "KORBAN", jenis: "ORANG", nama: "Korban Uji" }],
    };
    const r = await buatPerkara(penyidikUm, dasarPerkara);
    const pk = await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId }, include: { pihak: true } });
    assert.equal(pk.rezimKuhp, "BARU");
    const u = (await unsurPerkara(pk.id))[0].unsur;
    const e = await simpanEntri(penyidikUm, pk.id, { jalur: "PERISTIWA", waktuMulai: "2025-12-30T23:00", tempat: "Rumah korban", perbuatan: "Pelaku mengambil laptop milik korban dari ruang tamu", pihakIds: [pk.pihak[0].id], unsurIds: [u[1].id] });
    assert.deepEqual([e.berubah, e.rezimBerubah], [true, true]);
    const setelah = await db.perkara.findUniqueOrThrow({ where: { id: pk.id } });
    assert.equal(setelah.rezimKuhp, "PERALIHAN");
    assert.equal(setelah.tempusDariKronologis, true);
    assert.equal(setelah.pasalPerluDitinjau, true);
    assert.equal(setelah.tempusMulai.toISOString(), "2025-12-30T16:00:00.000Z");
    assert.equal(await db.auditLog.count({ where: { aksi: "TEMPUS_DARI_KRONOLOGIS", objekId: pk.id } }), 1);
    // Entri penanganan / tanpa unsur tidak memengaruhi tempus
    await simpanEntri(penyidikUm, pk.id, { jalur: "PERISTIWA", waktuMulai: "2025-01-01T10:00", tempat: "Pasar", perbuatan: "Pelaku terlihat mengamati rumah korban beberapa kali", pihakIds: [pk.pihak[0].id], unsurIds: [u[0].id] });
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: pk.id } })).tempusMulai.toISOString(), "2025-01-01T03:00:00.000Z");
    // Simpan ulang formulir perkara: tempus formulir diabaikan; peralihan harus dilengkapi lalu tanda tinjau hilang
    await tolak(() => ubahPerkara(penyidikUm, pk.id, dasarPerkara), /alasan pemilihan pasal/);
    await ubahPerkara(penyidikUm, pk.id, { ...dasarPerkara, pasal: [{ pasalId: pasal476, diterapkan: "BARU", alasanPeralihan: "Ancaman sama; KUHP baru membuka denda kategori V yang lebih ringan." }] });
    const ditinjau = await db.perkara.findUniqueOrThrow({ where: { id: pk.id } });
    assert.equal(ditinjau.pasalPerluDitinjau, false);
    assert.equal(ditinjau.tempusMulai.toISOString(), "2025-01-01T03:00:00.000Z");
  });

  await uji("K-05: saringan jalur, pihak, unsur, tingkat keyakinan", async () => {
    const semua = await daftarEntri(p106.id);
    assert.ok(semua.some((e) => e.jalur === "PENANGANAN") && semua.some((e) => e.jalur === "PERISTIWA"));
    assert.ok((await daftarEntri(p106.id, { jalur: "PENANGANAN" })).every((e) => e.jalur === "PENANGANAN"));
    assert.deepEqual((await daftarEntri(p106.id, { unsurId: unsur[0].id })).map((e) => e.id), [entriId]);
    assert.ok((await daftarEntri(p106.id, { pihakId: pihak[0].id })).some((e) => e.id === entriId));
    assert.ok((await daftarEntri(p106.id, { keyakinan: "BELUM_DIDUKUNG" })).every((e) => e.keyakinan === "BELUM_DIDUKUNG"));
  });

  await uji("K-04: ekspor naratif & CSV (sumber, status bukti, penyamaran korban anak)", async () => {
    await simpanEntri(penyidikUm, p106.id, { ...dasar, sumber: [{ dokumenId: sprindikId, halaman: "1" }] }, entriId);
    const n = await ekspor(p106.id, "naratif");
    assert.match(n, /I\. KRONOLOGIS PERISTIWA/);
    assert.match(n, /II\. KRONOLOGIS PENANGANAN/);
    assert.match(n, /hari Sabtu tanggal 20 Desember 2025 pukul 01\.00 WIB, bertempat di Rumah korban/);
    assert.match(n, /Sumber: Sprindik pencurian hlm\. 1/);
    const csv = await ekspor(p106.id, "csv");
    assert.ok(csv.startsWith("﻿\"No\",\"Jalur\""));
    // Korban anak disamarkan
    const p108 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/108/" } }, include: { pihak: true } });
    const penyidikPpa = await pengguna("penyidik-ppa");
    const korban = p108.pihak.find((x) => x.peran === "KORBAN")!;
    const u108 = (await unsurPerkara(p108.id))[0].unsur;
    await simpanEntri(penyidikPpa, p108.id, { jalur: "PERISTIWA", waktuMulai: "2026-11-25T16:00", tempat: "Rumah terlapor", perbuatan: "Terlapor membujuk korban masuk ke rumahnya", pihakIds: [korban.id], unsurIds: [u108[0].id] });
    const n108 = await ekspor(p108.id, "naratif");
    assert.ok(!n108.includes("Anak Korban"));
    assert.match(n108, /A\.K\. \(disamarkan\)/);
  });

  await tutupOcr();
  console.log(`\n${lulus} uji lulus${process.exitCode ? ", ada yang GAGAL" : ""}`);
}

main().finally(() => db.$disconnect());
