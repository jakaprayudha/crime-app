/**
 * Uji screening BAP otomatis: OCR selesai → BAP dicocokkan dengan unsur pasal → saran + dampak ke goal;
 * terima = tertaut ke matriks unsur (B-03); tolak tidak diusulkan ulang; hanya pemilik perkara yang boleh memutuskan.
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { prosesOcrVersi, unggahDokumen, unggahVersiBaru } from "../src/lib/dokumen/layanan";
import { analisisBap, cocokkanPihak, deteksiJenis, deteksiNama, ringkasanScreening, screeningUlang, terimaSaran, terimaSemua, tolakSaran } from "../src/lib/otomasi/screening";
import { hitungMatriks } from "../src/lib/berkas/matriks";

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

const BAP = `--- Halaman 1 ---
BERITA ACARA PEMERIKSAAN SAKSI
Pada hari ini Rabu tanggal 2 Desember 2026, saya penyidik telah memeriksa seorang laki-laki:
Nama : Wahyu Hidayat
Tempat/tgl lahir : Bandung, 4 Mei 1985
NIK : 3273010405850001
Pekerjaan : Karyawan swasta
Alamat : Jl. Merdeka No. 10, Bandung
Ia diperiksa dan didengar keterangannya sebagai saksi dalam keadaan sehat jasmani dan rohani.
1. Pertanyaan: Apakah saudara mengetahui aplikasi investasi KriptoMaju yang dipromosikan di Instagram?
Jawaban: Ya, saya melihat iklan KriptoMaju yang dibagikan akun @kriptomaju di Instagram dan grup WhatsApp.
--- Halaman 2 ---
2. Pertanyaan: Apa yang dijanjikan kepada saudara?
Jawaban: Saya dijanjikan keuntungan pasti 30 persen per bulan, ternyata aplikasi itu fiktif dan tidak terdaftar di OJK.
3. Pertanyaan: Berapa kerugian saudara?
Jawaban: Saya mentransfer Rp 750.000.000 melalui mobile banking ke rekening yang ditunjuk dan dana tidak dapat ditarik, sehingga saya mengalami kerugian Rp 750.000.000.
4. Pertanyaan: Apakah pelaku sengaja menyusun skema tersebut?
Jawaban: Menurut admin grup, pelaku sudah menyiapkan akun dan sengaja menyusun skema agar korban percaya.`;

const UNSUR_101 = [
  { id: "u1", teks: "Setiap Orang" },
  { id: "u2", teks: "Dengan sengaja" },
  { id: "u3", teks: "Mendistribusikan dan/atau mentransmisikan Informasi/Dokumen Elektronik" },
  { id: "u4", teks: "Berisi pemberitahuan bohong atau informasi menyesatkan" },
  { id: "u5", teks: "Mengakibatkan kerugian materiel bagi konsumen dalam Transaksi Elektronik" },
];

async function main() {
  await uji("analisis: jenis & terperiksa terdeteksi; unsur inti tampak didukung dengan kutipan + halaman", async () => {
    assert.equal(deteksiJenis(BAP), "BAP_SAKSI");
    assert.equal(deteksiNama(BAP), "Wahyu Hidayat");
    const h = analisisBap(BAP, UNSUR_101);
    const t = (id: string) => h.unsur.find((u) => u.unsurId === id);
    for (const id of ["u3", "u4", "u5"]) assert.equal(t(id)?.tingkat, "TINGGI", `${id} ${JSON.stringify(t(id))}`);
    assert.ok(t("u1") && t("u1")!.tingkat !== "RENDAH", "identitas terperiksa mendukung unsur subjek");
    assert.ok(t("u2"), "kesengajaan terindikasi");
    assert.equal(t("u5")!.kutipan[0].halaman, 2);
    assert.match(t("u5")!.kutipan[0].teks, /kerugian/i);
    assert.ok(t("u5")!.kutipan[0].kata.length > 0, "kata yang cocok disimpan untuk disorot");
    // Unsur pasal lain yang tidak dibahas BAP tidak boleh ikut terdukung (transfer m-banking ≠ akses ilegal)
    const lain = analisisBap(BAP, [{ id: "x1", teks: "Mengakses Komputer dan/atau Sistem Elektronik milik Orang lain" }, { id: "x2", teks: "Melakukan penganiayaan" }]);
    assert.ok(!lain.unsur.some((u) => u.tingkat !== "RENDAH"), JSON.stringify(lain.unsur.map((u) => [u.unsurId, u.tingkat])));
    const akses = analisisBap("BERITA ACARA PEMERIKSAAN TERSANGKA\nJawaban: Saya login ke server core banking memakai password pegawai hasil peretasan email.", [{ id: "x1", teks: "Mengakses Komputer dan/atau Sistem Elektronik milik Orang lain" }]);
    assert.equal(akses.unsur[0]?.tingkat, "TINGGI");
  });

  await uji("analisis: indikator hanya di pertanyaan penyidik atau dinegasikan tidak menghasilkan saran kuat", async () => {
    const tanya = "BERITA ACARA PEMERIKSAAN SAKSI\n1. Pertanyaan: Apakah saudara mengirim tautan investasi palsu yang dijanjikan keuntungan pasti dan menimbulkan kerugian Rp 5.000.000?\nJawaban: Saya tidak tahu apa-apa soal itu.";
    assert.ok(analisisBap(tanya, UNSUR_101).unsur.every((u) => u.tingkat === "RENDAH"), JSON.stringify(analisisBap(tanya, UNSUR_101).unsur));
    const sangkal = "BERITA ACARA PEMERIKSAAN TERSANGKA\nJawaban: Saya tidak sengaja dan tidak bermaksud apa pun.";
    assert.ok(!analisisBap(sangkal, [UNSUR_101[1]]).unsur.some((u) => u.tingkat !== "RENDAH"));
    assert.equal(deteksiJenis(sangkal), "BAP_TERSANGKA");
  });

  await uji("cocokkan nama terperiksa dengan pihak (abaikan gelar/huruf besar)", async () => {
    const pihak = [{ id: "a", nama: "Rudi Hartono" }, { id: "b", nama: "Wahyu Hidayat" }];
    assert.equal(cocokkanPihak("WAHYU HIDAYAT, S.Kom", pihak)?.id, "b");
    assert.equal(cocokkanPihak("Budi", pihak), null);
  });

  const [penyidik, kanit, luar] = await Promise.all(["penyidik", "kanit", "penyidik-um"].map(pengguna));
  const p101 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } }, include: { pihak: true } });
  const pelapor = p101.pihak.find((x) => x.nama === "Wahyu Hidayat")!;
  const r = await unggahDokumen(penyidik, p101.id, { jenisKode: "BAP_SAKSI", judul: "BAP Saksi Wahyu Hidayat (screening)", tanggalDokumen: "2026-12-02", pihakId: pelapor.id }, { nama: "bap-wahyu.txt", isi: Buffer.from(BAP) });

  await uji("OCR selesai → screening otomatis: saran tersimpan, pihak cocok, notifikasi ke pengunggah", async () => {
    assert.equal(await prosesOcrVersi(r.versiId), "SELESAI");
    const scr = await db.screeningBap.findUniqueOrThrow({ where: { versiId: r.versiId }, include: { saran: true } });
    assert.equal(scr.jenisTerdeteksi, "BAP_SAKSI");
    assert.equal(scr.pihakId, pelapor.id);
    assert.ok(scr.saran.filter((s) => s.tingkat !== "RENDAH").length >= 3, `saran: ${scr.saran.map((s) => s.tingkat).join(",")}`);
    const n = await db.notifikasi.findFirst({ where: { penggunaId: penyidik.id, kunci: `screening:${r.versiId}:${penyidik.id}` } });
    assert.ok(n && /unsur tampak didukung/.test(n.judul) && n.tautan?.endsWith(r.dokumenId));
    assert.ok(await db.auditLog.findFirst({ where: { aksi: "SCREENING_BAP", objekId: r.dokumenId } }));
  });

  await uji("ringkasan: dampak ke goal (unsur terbukti sekarang → bila saran diterima) & kekurangan tersisa", async () => {
    const s = await ringkasanScreening(r.dokumenId);
    assert.ok(s && s.scr);
    const m = await hitungMatriks(p101.id);
    assert.equal(s.goal.terbukti, m.terbukti);
    assert.ok(s.goal.sesudah >= s.goal.terbukti && s.goal.sesudah <= s.goal.total);
    for (const b of s.butir) assert.equal(b.sesudah, b.status === "SARAN" ? b.sebelum + 1 : b.sebelum);
    assert.equal(s.usang, false);
  });

  await uji("hanya penyidik/atasan perkara yang boleh memutuskan saran", async () => {
    const s = await db.saranScreening.findFirstOrThrow({ where: { dokumenId: r.dokumenId, status: "SARAN" } });
    await tolak(() => terimaSaran(luar, s.id), /tidak berwenang/);
    await tolak(() => screeningUlang(luar, r.dokumenId), /tidak berwenang/);
  });

  await uji("terima saran → tertaut di matriks unsur dengan kutipan & halaman; tidak bisa diputuskan dua kali", async () => {
    const s = await db.saranScreening.findFirstOrThrow({ where: { dokumenId: r.dokumenId, status: "SARAN", tingkat: "TINGGI" }, orderBy: { skor: "desc" } });
    const sebelum = (await hitungMatriks(p101.id)).pasal.flatMap((p) => p.unsur).find((u) => u.id === s.unsurId)!.jumlah;
    await terimaSaran(kanit, s.id);
    const b = await db.buktiUnsur.findUniqueOrThrow({ where: { perkaraId_unsurId_dokumenId: { perkaraId: p101.id, unsurId: s.unsurId, dokumenId: r.dokumenId } } });
    assert.equal(b.jenis, "KETERANGAN_SAKSI");
    assert.match(b.keterangan ?? "", /^Screening BAP: “/);
    assert.ok(b.halaman);
    const sesudah = (await hitungMatriks(p101.id)).pasal.flatMap((p) => p.unsur).find((u) => u.id === s.unsurId)!.jumlah;
    assert.equal(sesudah, sebelum + 1);
    assert.equal((await db.saranScreening.findUniqueOrThrow({ where: { id: s.id } })).status, "DITERIMA");
    await tolak(() => terimaSaran(kanit, s.id), /sudah diputuskan/);
  });

  await uji("tolak saran; screening ulang tidak mengusulkan lagi unsur yang sudah diputuskan", async () => {
    const s = await db.saranScreening.findFirstOrThrow({ where: { dokumenId: r.dokumenId, status: "SARAN" } });
    await tolakSaran(penyidik, s.id);
    const diputuskan = await db.saranScreening.findMany({ where: { dokumenId: r.dokumenId, status: { not: "SARAN" } } });
    await screeningUlang(penyidik, r.dokumenId);
    const baru = await db.saranScreening.findMany({ where: { dokumenId: r.dokumenId, status: "SARAN" } });
    for (const d of diputuskan) assert.ok(!baru.some((x) => x.unsurId === d.unsurId), "unsur yang sudah diputuskan tidak diusulkan ulang");
  });

  await uji("terima semua saran kuat sekaligus", async () => {
    const n = await terimaSemua(penyidik, r.dokumenId);
    assert.ok(n >= 1);
    assert.equal(await db.saranScreening.count({ where: { dokumenId: r.dokumenId, status: "SARAN", tingkat: { in: ["TINGGI", "SEDANG"] } } }), 0);
  });

  await uji("versi baru → screening ulang otomatis; saran versi lama yang belum diputuskan gugur", async () => {
    const v2 = await unggahVersiBaru(penyidik, r.dokumenId, "Perbaikan ketikan halaman 2", { nama: "bap-wahyu-v2.txt", isi: Buffer.from(BAP + "\n5. Pertanyaan: Ada tambahan?\nJawaban: Tidak ada.") });
    await prosesOcrVersi(v2.versiId);
    const s = await ringkasanScreening(r.dokumenId);
    assert.equal(s?.scr?.versiId, v2.versiId);
    assert.equal(s?.usang, false);
    assert.equal(await db.saranScreening.count({ where: { dokumenId: r.dokumenId, status: "SARAN", screening: { versiId: r.versiId } } }), 0);
  });

  await uji("dokumen bukan BAP tidak di-screening", async () => {
    const d = await unggahDokumen(penyidik, p101.id, { jenisKode: "SPRINDIK", judul: "Sprindik (uji screening)", nomorSurat: "SP.Sidik/99/XII/2026", tanggalDokumen: "2026-12-01" }, { nama: "sprindik.txt", isi: Buffer.from("SURAT PERINTAH PENYIDIKAN\nNomor: SP.Sidik/99/XII/2026\nUntuk melakukan penyidikan atas laporan kerugian Rp 750.000.000 melalui aplikasi.") });
    await prosesOcrVersi(d.versiId);
    assert.equal(await db.screeningBap.count({ where: { dokumenId: d.dokumenId } }), 0);
    await tolak(() => screeningUlang(penyidik, d.dokumenId), /tidak dikenali sebagai BAP/);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().finally(() => db.$disconnect());
