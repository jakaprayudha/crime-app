/**
 * Uji screening BAP otomatis: OCR selesai → BAP dicocokkan dengan unsur pasal → saran + dampak ke goal;
 * terima = tertaut ke matriks unsur (B-03); tolak tidak diusulkan ulang; hanya pemilik perkara yang boleh memutuskan.
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { prosesOcrVersi, unggahDokumen, unggahVersiBaru } from "../src/lib/dokumen/layanan";
import { analisisAiVersi, analisisBap, cocokkanPihak, deteksiJenis, deteksiNama, ringkasanScreening, screeningUlang, terimaSaran, terimaSemua, tolakSaran } from "../src/lib/otomasi/screening";
import { analisisAi, GalatAi, type HasilAiMentah, type PemanggilAi } from "../src/lib/otomasi/ai";
import { pulihkan, samarkan } from "../src/lib/otomasi/samaran";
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

  // ───────────── Lapis AI (Claude API) — tanpa memanggil layanan sungguhan ─────────────

  await uji("penyamaran: nama, NIK, telepon, email, rekening, alamat, TTL diganti token; nominal & tanggal kejadian tetap", async () => {
    const teks = `Nama : Wahyu Hidayat\nTempat/tgl lahir : Bandung, 4 Mei 1985\nNIK : 3273010405850001\nAlamat : Jl. Merdeka No. 10, Bandung\nJawaban: Saya (Wahyu) dihubungi Rudi Hartono lewat 0812-3456-7890 / rudi.h@mail.com, lalu mentransfer Rp 750.000.000 ke rekening 1234567890 pada 2 Desember 2026.`;
    const h = samarkan(teks, ["Rudi Hartono", "Wahyu Hidayat"]);
    for (const rahasia of ["Wahyu", "Hidayat", "Rudi", "3273010405850001", "0812-3456-7890", "rudi.h@mail.com", "1234567890", "Merdeka", "1985"]) assert.ok(!h.teks.includes(rahasia), `bocor: ${rahasia}\n${h.teks}`);
    for (const tetap of ["Rp 750.000.000", "2 Desember 2026", "mentransfer"]) assert.ok(h.teks.includes(tetap), `hilang: ${tetap}`);
    assert.match(h.teks, /Saya \(\[PIHAK_\d+\]\)/, "nama panggilan ikut disamarkan dengan token yang sama");
    const pulih = pulihkan(h.teks, h.peta);
    for (const asli of ["Nama : Wahyu Hidayat", "NIK : 3273010405850001", "Rudi Hartono", "rekening 1234567890", "Saya (Wahyu Hidayat)"]) assert.ok(pulih.includes(asli), `tidak pulih: ${asli}\n${pulih}`);
    const kata = samarkan("Jawaban: Saya dijanjikan keuntungan palsu oleh Budi.", ["Saksi NIK palsu", "Budi Santoso"]).teks;
    assert.ok(kata.includes("keuntungan palsu") && !kata.includes("Budi"), `kata biasa dalam nama pihak tidak boleh ikut disamarkan: ${kata}`);
  });

  const unsurAi = UNSUR_101.map((u) => ({ ...u, pasal: "Pasal 28 ayat (1) UU ITE" }));
  let promptTerkirim = "";
  // Stub Claude: jawaban memakai token terperiksa yang benar-benar ada di prompt (nomor token bergantung daftar pihak)
  const jawabanPalsu = (h: Partial<HasilAiMentah> = {}): PemanggilAi => async ({ pengguna }) => {
    promptTerkirim = pengguna;
    const tok = pengguna.match(/Nama : (\[PIHAK_\d+\])/)?.[1] ?? "[PIHAK_1]";
    return JSON.parse(JSON.stringify(jawaban(h)).replaceAll("[PIHAK_1]", tok));
  };
  const jawaban = (h: Partial<HasilAiMentah>) => {
    return {
      model: "claude-opus-5-5", pemakaian: { masuk: 1200, keluar: 300, cacheBaca: 0 },
      hasil: {
        jenis_bap: "BAP_SAKSI",
        ringkasan: "[PIHAK_1] mengaku tertipu investasi dan mentransfer Rp 750.000.000.",
        unsur: [
          { kode: "U5", penilaian: "MENDUKUNG", kekuatan: "KUAT", alasan: "[PIHAK_1] menerangkan kerugian akibat transaksi di aplikasi.", kutipan: ["Jawaban: Saya mentransfer Rp 750.000.000 melalui mobile banking ke rekening yang ditunjuk"] },
          { kode: "U4", penilaian: "MENDUKUNG", kekuatan: "KUAT", alasan: "Ada janji keuntungan pasti yang ternyata fiktif.", kutipan: ["kutipan rekaan yang tidak ada di BAP sama sekali"] },
          { kode: "U2", penilaian: "MEMBANTAH", kekuatan: "SEDANG", alasan: "Terperiksa menyatakan pelaku tidak sengaja.", kutipan: [] },
          { kode: "U3", penilaian: "TIDAK_DIBAHAS", kekuatan: "LEMAH", alasan: "", kutipan: [] },
          { kode: "U99", penilaian: "MENDUKUNG", kekuatan: "KUAT", alasan: "kode tidak dikenal", kutipan: [] },
        ],
        pertanyaan_lanjutan: [{ kode: "U3", pertanyaan: "Dari mana [PIHAK_1] menerima tautan aplikasi?" }],
        ...h,
      } as HasilAiMentah,
    };
  };

  await uji("AI: prompt yang dikirim tersamar & dibungkus <bap>; kutipan diverifikasi, rekaan dibuang; halaman dihitung server", async () => {
    const h = await analisisAi(BAP, unsurAi, ["Wahyu Hidayat", "Rudi Hartono"], { pemanggil: jawabanPalsu(), mode: "AKTIF" });
    assert.ok(!/Wahyu|Hidayat|3273010405850001/.test(promptTerkirim), "data pribadi tidak boleh terkirim");
    assert.match(promptTerkirim, /<bap>[\s\S]*\[PIHAK_1\][\s\S]*<\/bap>/);
    assert.match(promptTerkirim, /U5\. Mengakibatkan kerugian materiel/);
    const u = (id: string) => h.unsur.find((x) => x.unsurId === id);
    assert.equal(u("u5")?.tingkat, "TINGGI");
    assert.equal(u("u5")?.kutipan[0].halaman, 2, "halaman dari penanda OCR, bukan dari AI");
    assert.equal(u("u4")?.tingkat, "RENDAH", "tanpa kutipan yang terbukti ada → diturunkan jadi indikasi lemah");
    assert.equal(u("u4")?.kutipanDibuang, 1);
    assert.equal(u("u2")?.arah, "MEMBANTAH");
    assert.equal(u("u3"), undefined, "TIDAK_DIBAHAS tidak menjadi saran");
    assert.equal(h.unsur.length, 3, "kode unsur tak dikenal diabaikan");
    assert.match(h.ringkasan, /^Wahyu Hidayat mengaku/, "token dipulihkan di hasil yang disimpan");
    assert.equal(h.pertanyaan[0].unsurId, "u3");
    assert.ok(h.disamarkan && (h.jumlahSamaran.PIHAK ?? 0) >= 1 && (h.jumlahSamaran.NIK ?? 0) === 1);
  });

  const d2 = await unggahDokumen(penyidik, p101.id, { jenisKode: "BAP_SAKSI", judul: "BAP Saksi Wahyu (AI)", tanggalDokumen: "2026-12-03", pihakId: pelapor.id }, { nama: "bap-ai.txt", isi: Buffer.from(BAP) });
  await prosesOcrVersi(d2.versiId); // AI_SCREENING_MODE belum diset → hanya kamus
  const denganMode = async <T,>(mode: string | undefined, fn: () => Promise<T>) => {
    const lama = process.env.AI_SCREENING_MODE;
    if (mode) process.env.AI_SCREENING_MODE = mode; else delete process.env.AI_SCREENING_MODE;
    try { return await fn(); } finally { if (lama === undefined) delete process.env.AI_SCREENING_MODE; else process.env.AI_SCREENING_MODE = lama; }
  };

  await uji("AI nonaktif (bawaan): tidak ada pemanggilan; status TIDAK_AKTIF", async () => {
    let dipanggil = false;
    const h = await denganMode(undefined, () => analisisAiVersi(d2.versiId, { pemanggil: async () => { dipanggil = true; throw new Error("x"); } }));
    assert.equal(h, null);
    assert.equal(dipanggil, false);
    assert.equal((await db.screeningBap.findUniqueOrThrow({ where: { versiId: d2.versiId } })).statusAi, "TIDAK_AKTIF");
  });

  await uji("AI aktif: saran kamus diganti saran AI (alasan, arah); jejak audit tanpa isi BAP", async () => {
    await denganMode("AKTIF", () => analisisAiVersi(d2.versiId, { pemanggil: jawabanPalsu() }));
    const scr = await db.screeningBap.findUniqueOrThrow({ where: { versiId: d2.versiId }, include: { saran: true } });
    assert.equal(scr.statusAi, "SELESAI");
    assert.equal(scr.modelAi, "claude-opus-5-5");
    assert.equal(scr.disamarkan, true);
    assert.ok(scr.saran.every((x) => x.sumber === "AI"), "saran kamus yang belum diputuskan diganti");
    assert.ok(scr.saran.some((x) => x.arah === "MEMBANTAH"));
    assert.match(scr.ringkasanAi ?? "", /Wahyu Hidayat/);
    const log = await db.auditLog.findFirstOrThrow({ where: { aksi: "AI_SCREENING", objekId: d2.dokumenId }, orderBy: { id: "desc" } });
    const isi = JSON.stringify(log.detail);
    assert.ok(!/Wahyu|mentransfer|750/.test(isi), `audit tidak boleh memuat isi BAP: ${isi}`);
    assert.match(isi, /"disamarkan":true/);
    const r = await ringkasanScreening(d2.dokumenId);
    assert.ok(r && r.scr && r.butir.find((b) => b.arah === "MEMBANTAH" && b.sesudah === b.sebelum), "keterangan membantah tidak menambah alat bukti");
  });

  await uji("keterangan yang membantah tidak bisa diterima sebagai alat bukti", async () => {
    const s = await db.saranScreening.findFirstOrThrow({ where: { dokumenId: d2.dokumenId, arah: "MEMBANTAH", status: "SARAN" } });
    await tolak(() => terimaSaran(penyidik, s.id), /membantah unsur/);
    const kuat = await db.saranScreening.findFirstOrThrow({ where: { dokumenId: d2.dokumenId, arah: "MENDUKUNG", tingkat: "TINGGI" } });
    await terimaSaran(penyidik, kuat.id);
    const b = await db.buktiUnsur.findFirstOrThrow({ where: { dokumenId: d2.dokumenId, unsurId: kuat.unsurId } });
    assert.match(b.keterangan ?? "", /^Screening BAP \(AI\): “/);
  });

  await uji("AI gagal (mis. kunci API salah): status GAGAL + alasan, saran kamus tetap tersedia", async () => {
    const d3 = await unggahDokumen(penyidik, p101.id, { jenisKode: "BAP_SAKSI", judul: "BAP Saksi Wahyu (AI gagal)", tanggalDokumen: "2026-12-03", pihakId: pelapor.id }, { nama: "bap-ai2.txt", isi: Buffer.from(BAP) });
    await prosesOcrVersi(d3.versiId);
    const sebelum = await db.saranScreening.count({ where: { dokumenId: d3.dokumenId, sumber: "KAMUS" } });
    await denganMode("AKTIF", () => analisisAiVersi(d3.versiId, { pemanggil: async () => { throw new GalatAi("Kunci API Claude tidak valid atau belum diatur (ANTHROPIC_API_KEY)"); } }));
    const scr = await db.screeningBap.findUniqueOrThrow({ where: { versiId: d3.versiId } });
    assert.equal(scr.statusAi, "GAGAL");
    assert.match(scr.catatanAi ?? "", /Kunci API/);
    assert.ok(sebelum > 0 && (await db.saranScreening.count({ where: { dokumenId: d3.dokumenId, sumber: "KAMUS" } })) === sebelum);
    assert.ok(await db.auditLog.findFirst({ where: { aksi: "AI_SCREENING_GAGAL", objekId: d3.dokumenId } }));
  });

  await uji("mode SIMULASI: alur AI berjalan tanpa layanan eksternal, hasil ditandai simulasi", async () => {
    const d4 = await unggahDokumen(penyidik, p101.id, { jenisKode: "BAP_SAKSI", judul: "BAP Saksi Wahyu (simulasi)", tanggalDokumen: "2026-12-03", pihakId: pelapor.id }, { nama: "bap-sim.txt", isi: Buffer.from(BAP) });
    await denganMode("SIMULASI", () => prosesOcrVersi(d4.versiId));
    const scr = await db.screeningBap.findUniqueOrThrow({ where: { versiId: d4.versiId }, include: { saran: true } });
    assert.equal(scr.statusAi, "SELESAI");
    assert.equal(scr.modeAi, "SIMULASI");
    assert.ok(scr.saran.length > 0 && scr.saran.every((x) => x.sumber === "SIMULASI"));
    assert.match(scr.ringkasanAi ?? "", /SIMULASI/);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().finally(() => db.$disconnect());
