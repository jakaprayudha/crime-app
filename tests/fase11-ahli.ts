/**
 * Uji fase 11: Ahli — A-01 direktori & sertifikasi, konflik kepentingan, A-02 pertanyaan tertaut unsur (US-04),
 * persetujuan (berbiaya → Kasubdit), A-03 status & tenggat, A-04 portal (US-05), A-05 jawaban → matriks & kronologis, RTLS tertutup.
 */
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { db } from "../src/lib/db";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { hitungDasbor } from "../src/lib/dasbor";
import {
  ahliJawab, ahliMulaiPeriksa, ahliTerima, ahliUnggahBap, bahanUntukAhli, buatAkunPortal, buatPermintaan, hakAhli, kirimSurat, permintaanPortal,
  pindaiAhli, putuskanPermintaan, saranBidang, simpanAhli, statusSertifikasi, tambahBahan, tautkanJawabanKeEntri,
} from "../src/lib/ahli/layanan";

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

async function main() {
  const [penyidik, penyidik2, kanit, kasubdit, mindik, wassidik, akunAhli] = await Promise.all(["penyidik", "penyidik2", "kanit", "kasubdit", "mindik", "wassidik", "ahli"].map(pengguna));
  const perkara = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } } });
  const id = perkara.id;
  const unsur = (await db.perkaraPasal.findFirstOrThrow({ where: { perkaraId: id }, include: { pasalVersi: { include: { unsur: { orderBy: { urutan: "asc" } } } } } })).pasalVersi.unsur;
  const andi = await db.ahli.findFirstOrThrow({ where: { nama: "Dr. Andi Wijaya" } });
  const sri = await db.ahli.findFirstOrThrow({ where: { nama: "Prof. Sri Rahayu" } });
  const bambang = await db.ahli.findFirstOrThrow({ where: { nama: "Dr. Bambang Setiadi" } });
  const dasar = { ahliId: andi.id, bidangKode: "FORENSIK_DIGITAL", alasan: "Keaslian tangkapan layar dan jejak transfer kripto perlu keahlian forensik digital", pertanyaan: [{ teks: "Apakah bukti elektronik asli berdasarkan nilai hash?", unsurIds: [unsur[0].id] }, { teks: "Siapa pemilik akun yang mengirim tautan investasi?", unsurIds: [unsur[1].id, unsur[0].id] }] };
  let pid = "", pidBiaya = "";

  await uji("A-01/A-02: 7 bidang + templat; saran bidang dari UU pasal; status sertifikasi", async () => {
    assert.equal(await db.bidangAhli.count(), 7);
    assert.ok((await db.bidangAhli.findUniqueOrThrow({ where: { kode: "BAHASA" } })).templat.length >= 3);
    const saran = (await saranBidang(id)).map((b) => b.kode);
    assert.ok(saran.includes("FORENSIK_DIGITAL") && saran.includes("BAHASA"));
    assert.equal(statusSertifikasi(bambang).berlaku, false, "sertifikasi BPKP berakhir Juni 2026");
    assert.equal(statusSertifikasi(andi).berlaku, true);
  });

  await uji("A-01: direktori dikelola Mindik/tim hukum; akun portal dibuat sekali (kata sandi tampil sekali)", async () => {
    await tolak(() => simpanAhli(penyidik, { nama: "X", bidang: ["BAHASA"], instansi: "Y" }), /dikelola Mindik/);
    const k = await simpanAhli(mindik, { nama: "Dr. Konflik Hidayat", bidang: ["FORENSIK_DIGITAL"], instansi: "Lab Swasta", konflik: ["Wahyu Hidayat"] });
    const akun = await buatAkunPortal(mindik, sri.id);
    assert.match(akun.nrp, /^ahli-[0-9a-f]{6}$/);
    assert.ok(akun.sandi.length >= 12);
    await tolak(() => buatAkunPortal(mindik, sri.id), /sudah memiliki akun/);
    assert.equal((await db.pengguna.findUniqueOrThrow({ where: { nrp: akun.nrp } })).peran, "AHLI");
    await tolak(() => buatPermintaan(penyidik, id, { ...dasar, ahliId: k.id }), /Konflik kepentingan/);
    assert.equal(await db.auditLog.count({ where: { aksi: "AHLI_KONFLIK_TERDETEKSI", objekId: id } }), 1);
  });

  await uji("US-04/langkah 2: validasi — hak, bidang, sertifikasi kedaluwarsa, pertanyaan wajib tertaut unsur", async () => {
    await tolak(() => buatPermintaan(penyidik2, id, dasar), /tidak berwenang/);
    await tolak(() => buatPermintaan(penyidik, id, { ...dasar, bidangKode: "BAHASA" }), /tidak terdaftar pada bidang/);
    await tolak(() => buatPermintaan(penyidik, id, { ...dasar, ahliId: bambang.id, bidangKode: "AKUNTAN_FORENSIK" }), /Sertifikasi Ahli kedaluwarsa/);
    await tolak(() => buatPermintaan(penyidik, id, { ...dasar, pertanyaan: [{ teks: "Pertanyaan tanpa unsur sama sekali", unsurIds: [] }] }), /belum ditautkan ke unsur/);
    assert.equal((await hakAhli(wassidik, id)).ubah, false);
    assert.equal((await hakAhli(akunAhli, id)).perkara, null, "Ahli tidak mengakses perkara di luar portal");
  });

  await uji("Langkah 1–4: permintaan + tindakan RTLS otomatis; Kanit menyetujui keduanya; pengaju tidak bisa menyetujui", async () => {
    const x = await buatPermintaan(penyidik, id, dasar);
    pid = x.id;
    assert.equal(x.status, "MENUNGGU_PERSETUJUAN");
    const t = await db.tindakanRtls.findUniqueOrThrow({ where: { id: x.tindakanRtlsId! } });
    assert.match(t.tindakan, /Minta keterangan Ahli Forensik digital/);
    assert.equal(t.persetujuan, "MENUNGGU");
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "AHLI_PERSETUJUAN" } }));
    await tolak(() => putuskanPermintaan(penyidik, pid, true, ""), /Hanya atasan/);
    await putuskanPermintaan(kanit, pid, true, "");
    assert.equal((await db.permintaanAhli.findUniqueOrThrow({ where: { id: pid } })).status, "DISETUJUI");
    assert.equal((await db.tindakanRtls.findUniqueOrThrow({ where: { id: t.id } })).persetujuan, "DISETUJUI");
  });

  await uji("Langkah 4: permintaan berbiaya wajib Kasubdit/Direktur", async () => {
    const x = await buatPermintaan(penyidik, id, { ...dasar, ahliId: sri.id, bidangKode: "BAHASA", biaya: "5000000", pertanyaan: [{ teks: "Apa makna unggahan promosi investasi tersebut?", unsurIds: [unsur[0].id] }] });
    pidBiaya = x.id;
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kasubdit.id, jenis: "AHLI_PERSETUJUAN" } }));
    await tolak(() => putuskanPermintaan(kanit, pidBiaya, true, ""), /wajib disetujui Kasubdit/);
    await putuskanPermintaan(kasubdit, pidBiaya, true, "Anggaran tersedia");
    assert.equal((await db.permintaanAhli.findUniqueOrThrow({ where: { id: pidBiaya } })).status, "DISETUJUI");
  });

  let bahanDok = "";
  await uji("Langkah 5: bahan (dokumen + BB elektronik dengan cek hash), surat wajib, tenggat per tahap", async () => {
    await tolak(() => kirimSurat(mindik, pid, { nomorSurat: "B/1", dokumenSuratId: "x" }), /Pilih dokumen surat/);
    const dok = await db.dokumen.findFirstOrThrow({ where: { perkaraId: id, status: "AKTIF", jenisKode: "BAP_SAKSI" } });
    const b = await tambahBahan(penyidik, pid, { dokumenId: dok.id });
    bahanDok = b.id;
    await tolak(() => tambahBahan(penyidik, pid, { dokumenId: dok.id }), /sudah menjadi bahan/);
    const ponsel = await db.barangBukti.findFirstOrThrow({ where: { perkaraId: id, salinanKunci: { not: null } } });
    assert.equal((await tambahBahan(penyidik, pid, { barangBuktiId: ponsel.id })).hashDiperiksa, "COCOK");
    const surat = (await unggahDokumen(penyidik, id, { jenisKode: "SURAT_PERMINTAAN_AHLI", judul: "Surat permintaan Ahli forensik", nomorSurat: "B/90/XII/2026", tanggalDokumen: new Date().toISOString().slice(0, 10) }, { nama: "s.txt", isi: Buffer.from("surat") })).dokumenId;
    assert.equal(await permintaanPortal(akunAhli, pid), null, "portal tertutup sebelum surat dikirim");
    const r = await kirimSurat(mindik, pid, { nomorSurat: "B/90/XII/2026", dokumenSuratId: surat });
    assert.ok(r.portal);
    const x = await db.permintaanAhli.findUniqueOrThrow({ where: { id: pid } });
    assert.equal(x.status, "DIMINTA");
    assert.ok(x.tenggatTerima! < x.tenggatBahan! && x.tenggatBahan! < x.tenggatPemeriksaan! && x.tenggatPemeriksaan! < x.tenggatBap!);
    assert.equal(await db.notifikasi.count({ where: { penggunaId: akunAhli.id, jenis: "AHLI_PERMINTAAN_MASUK" } }), 1);
  });

  await uji("A-03/R-04: peringatan tenggat tahap ke Ahli, pembuat, dan atasan — sekali per ambang", async () => {
    const x = await db.permintaanAhli.findUniqueOrThrow({ where: { id: pid } });
    const kini = new Date(x.tenggatTerima!.getTime() - 12 * 3600_000);
    await pindaiAhli(kini); await pindaiAhli(kini);
    const n = await db.notifikasi.findMany({ where: { jenis: "AHLI_TENGGAT", judul: { contains: "menerima permintaan" } } });
    assert.deepEqual(new Set(n.map((y) => y.penggunaId)), new Set([akunAhli.id, penyidik.id, kanit.id]));
  });

  await uji("A-04/US-05: portal hanya untuk Ahli tujuan; bahan diunduh dengan cek hash & dicatat", async () => {
    const akunSri = await db.pengguna.findFirstOrThrow({ where: { profilAhli: { id: sri.id } } });
    assert.equal(await permintaanPortal(akunSri, pid), null, "Ahli lain tidak bisa membuka");
    assert.equal(await bahanUntukAhli(akunSri, bahanDok), null);
    const x = await permintaanPortal(akunAhli, pid);
    assert.ok(x && x.bahan.length === 2);
    const b = await bahanUntukAhli(akunAhli, bahanDok);
    assert.ok(b && b.isi.length > 0 && /^[0-9a-f]{64}$/.test(b.sha256));
    assert.ok(await db.auditLog.count({ where: { aksi: "AHLI_AKSES_BAHAN", penggunaId: akunAhli.id } }));
    assert.ok(await db.auditLog.count({ where: { aksi: "PORTAL_AHLI_DIBUKA", penggunaId: akunAhli.id } }));
  });

  await uji("Langkah 6–8 + A-05: Ahli menjawab & unggah BAP → matriks keterangan Ahli, RTLS selesai otomatis", async () => {
    const qs = await db.pertanyaanAhli.findMany({ where: { permintaanId: pid }, orderBy: { nomor: "asc" } });
    await tolak(() => ahliJawab(akunAhli, qs[0].id, "Jawaban sebelum menerima permintaan"), /selama pemeriksaan/);
    await ahliTerima(akunAhli, pid);
    await ahliMulaiPeriksa(akunAhli, pid);
    await tolak(() => ahliJawab(akunAhli, qs[0].id, "pendek"), /minimal 10/);
    await ahliJawab(akunAhli, qs[0].id, "Ya, nilai SHA-256 salinan identik dengan berita acara akuisisi sehingga data asli.");
    const pdf = await PDFDocument.create(); pdf.addPage(); const bap = Buffer.from(await pdf.save());
    await tolak(() => ahliUnggahBap(akunAhli, pid, { nama: "bap.pdf", isi: bap }, true), /Jawab semua pertanyaan/);
    await ahliJawab(akunAhli, qs[1].id, "Akun pengirim tautan terdaftar atas nomor yang dikuasai terlapor pada waktu kejadian.");
    await tolak(() => ahliUnggahBap(akunAhli, pid, { nama: "bap.txt", isi: Buffer.from("teks") }, true), /PDF/);
    await tolak(() => ahliUnggahBap(akunAhli, pid, { nama: "bap.pdf", isi: bap }, false), /pernyataan/);
    const r = await ahliUnggahBap(akunAhli, pid, { nama: "bap.pdf", isi: bap }, true);
    const x = await db.permintaanAhli.findUniqueOrThrow({ where: { id: pid } });
    assert.equal(x.status, "BAP_SELESAI");
    const d = await db.dokumen.findUniqueOrThrow({ where: { id: r.dokumenId } });
    assert.equal(d.jenisKode, "BAP_AHLI");
    assert.equal(d.dibuatOlehId, akunAhli.id);
    const bukti = await db.buktiUnsur.findMany({ where: { perkaraId: id, dokumenId: r.dokumenId } });
    assert.deepEqual(new Set(bukti.map((b) => b.unsurId)), new Set([unsur[0].id, unsur[1].id]));
    assert.ok(bukti.every((b) => b.jenis === "KETERANGAN_AHLI"));
    const t = await db.tindakanRtls.findUniqueOrThrow({ where: { id: x.tindakanRtlsId! }, include: { bukti: true } });
    assert.equal(t.status, "SELESAI");
    assert.equal(t.bukti[0].dokumenId, r.dokumenId);
    assert.equal(await bahanUntukAhli(akunAhli, bahanDok), null, "akses bahan ditutup setelah BAP selesai");
  });

  await uji("A-05: jawaban Ahli menjadi sumber entri kronologis (keyakinan dihitung ulang)", async () => {
    const q = await db.pertanyaanAhli.findFirstOrThrow({ where: { permintaanId: pid, nomor: 2 } });
    const e = await db.entriKronologis.findFirstOrThrow({ where: { perkaraId: id, jalur: "PERISTIWA" } });
    const sebelum = await db.sumberEntri.count({ where: { entriId: e.id } });
    await tautkanJawabanKeEntri(penyidik, q.id, e.id);
    assert.equal(await db.sumberEntri.count({ where: { entriId: e.id } }), sebelum + 1);
    const s = await db.sumberEntri.findFirstOrThrow({ where: { entriId: e.id, kutipan: { startsWith: "Jawaban Ahli no. 2" } } });
    assert.ok(s);
  });

  await uji("RM-06: dasbor menghitung permintaan Ahli tertunda", async () => {
    const d = await hitungDasbor(kanit);
    assert.ok(d.ahli.tertunda >= 1, "permintaan berbiaya masih menunggu surat");
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
