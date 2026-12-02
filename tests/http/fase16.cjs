/** Uji HTTP screening BAP otomatis: unggah BAP lewat formulir → OCR → panel screening + dampak goal → terima saran (tertaut ke matriks). */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

const BAP = `BERITA ACARA PEMERIKSAAN SAKSI
Nama : Wahyu Hidayat
Pekerjaan : Karyawan swasta
Jawaban: Saya melihat iklan investasi yang dibagikan di grup WhatsApp dan Instagram.
Jawaban: Saya dijanjikan keuntungan pasti, ternyata aplikasinya fiktif.
Jawaban: Saya mentransfer Rp 50.000.000 lewat mobile banking dan mengalami kerugian karena dana tidak dapat ditarik.`;

(async () => {
  const k = {};
  for (const n of ["penyidik", "penyidik-um"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/101/" } }, include: { pihak: true } });
  const pelapor = p.pihak.find((x) => x.nama === "Wahyu Hidayat");
  const judul = "BAP Saksi Wahyu (HTTP screening)";

  let r = await k.penyidik.kirim(`/perkara/${p.id}/berkas`, 'name="berkas"', { jenisKode: "BAP_SAKSI", judul, tanggalDokumen: "2026-12-02", pihakId: pelapor.id, berkas: { isi: Buffer.from(BAP), nama: "bap.txt", mime: "text/plain" } });
  cek(/Dokumen tersimpan\. OCR berjalan[^<]*Hasil screening BAP/.test(r.html), "unggah BAP: pesan menyebut hasil screening akan muncul");
  const dok = await db.dokumen.findFirst({ where: { perkaraId: p.id, judul } });
  const hal = `/perkara/${p.id}/dokumen/${dok.id}`;

  // OCR + screening berjalan di latar belakang (after) → tunggu panel terisi
  for (let i = 0; i < 40; i++) { r = await k.penyidik.req(hal); if (r.mentah.includes("data-saran=") && !r.mentah.includes('data-ai="proses"')) break; await tidur(1000); }
  cek(r.status === 200 && r.html.includes("Screening BAP otomatis") && r.mentah.includes("data-saran="), "halaman dokumen: panel screening berisi saran unsur");
  cek(/data-goal-sekarang="\d+" data-goal-sesudah="\d+"/.test(r.mentah) && r.html.includes("Dampak ke goal perkara"), "panel menampilkan dampak ke goal (unsur terbukti sekarang → sesudah)");
  cek(r.html.includes("Jenis terdeteksi") && r.html.includes("BAP Saksi") && r.html.includes("cocok: pelapor perkara"), "jenis BAP & terperiksa terdeteksi, cocok dengan pihak");
  cek(/<mark[^>]*>/.test(r.mentah), "kata pendukung disorot di kutipan");
  cek(r.mentah.includes('data-ai="ringkasan"') && r.html.includes("Mode simulasi AI") && r.html.includes("AI mode simulasi"), "lapis AI (simulasi): ringkasan keterangan + label sumber analisis");
  const scr = await db.screeningBap.findFirst({ where: { dokumenId: (await db.dokumen.findFirst({ where: { perkaraId: p.id, judul } })).id } });
  cek(scr && scr.statusAi === "SELESAI" && scr.modeAi === "SIMULASI", "status analisis AI tersimpan (SELESAI, SIMULASI)");

  const berkas = await k.penyidik.req(`/perkara/${p.id}/berkas`);
  cek(/\d+ saran unsur/.test(berkas.html), "daftar berkas: penanda jumlah saran screening");
  const notif = await db.notifikasi.findFirst({ where: { penggunaId: (await db.pengguna.findUnique({ where: { nrp: "penyidik" } })).id, jenis: "SCREENING_BAP", tautan: hal } });
  cek(!!notif, "notifikasi screening ke pengunggah dengan tautan ke dokumen");

  const s = await db.saranScreening.findFirst({ where: { dokumenId: dok.id, status: "SARAN", tingkat: "TINGGI" }, orderBy: { skor: "desc" } });
  r = await k.penyidik.kirim(hal, (f) => f.includes(`value="${s.id}"`) && f.includes("Terima &amp; tautkan"));
  const b = await db.buktiUnsur.findFirst({ where: { dokumenId: dok.id, unsurId: s.unsurId } });
  cek(!!b && /^Screening BAP/.test(b.keterangan || "") && (await db.saranScreening.findUnique({ where: { id: s.id } })).status === "DITERIMA", "terima saran via formulir → tertaut di matriks unsur");

  r = await k["penyidik-um"].req(hal);
  cek(r.status === 404, "penyidik direktorat lain tidak bisa membuka dokumen & screening");

  await db.$disconnect();
  selesai();
})();
