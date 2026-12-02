/** Uji HTTP fase 9: tab Tahanan — catat penangkapan, tetapkan penahanan, pengajuan perpanjangan + surat templat, hak akses. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const ok = (r) => (r.html.match(/bg-green-50[^>]*>([^<]+)/) || [])[1];
const lokal = (d) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");
const hariIni = () => lokal(new Date()).slice(0, 10);

(async () => {
  const k = {};
  for (const n of ["penyidik", "kanit", "mindik", "wassidik", "penyidik-um"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } } });
  const ts = await db.pihak.create({ data: { perkaraId: p.id, peran: "TERSANGKA", nama: "Dedi Kurniawan", tanggalLahir: new Date("1988-02-02"), urutan: 20 } });
  const hal = `/perkara/${p.id}/tahanan`, berkas = `/perkara/${p.id}/berkas`;
  for (const [jenisKode, judul] of [["SP_KAP", "SP Kap Dedi"], ["SP_HAN", "SP Han Dedi"]])
    await k.penyidik.kirim(berkas, 'name="berkas"', { jenisKode, judul, nomorSurat: `${jenisKode}/5/XII/2026`, tanggalDokumen: hariIni(), pihakId: ts.id, berkas: { isi: Buffer.from(judul), nama: "s.txt", mime: "text/plain" } });
  const [spKap, spHan] = await Promise.all(["SP Kap Dedi", "SP Han Dedi"].map((judul) => db.dokumen.findFirst({ where: { perkaraId: p.id, judul } })));
  cek(spKap && spHan, "surat perintah penangkapan & penahanan terunggah");

  let r = await k.penyidik.req(hal);
  cek(r.status === 200 && r.html.includes(">Tahanan<") && r.html.includes("Catat penangkapan / penahanan") && r.html.includes("belum diverifikasi tim hukum"), "tab Tahanan + formulir + peringatan konfigurasi");
  r = await k.penyidik.kirim(hal, 'name="pihakId"', { pihakId: ts.id, kode: "PENANGKAPAN", mulai: lokal(new Date(Date.now() - 2 * 3600_000)), dokumenId: spKap.id });
  // Formulir hilang setelah berhasil (tersangka sudah tercatat) → periksa database
cek(!galat(r.html) && (await db.tahanan.count({ where: { pihakId: ts.id, status: "AKTIF" } })) === 1, "catat penangkapan via formulir (TH-01)");
  r = await k.penyidik.req(hal);
  cek(/\d+ jam lagi/.test(r.html) && r.html.includes("Tetapkan penahanan"), "penghitung jam penangkapan tampil (TH-02)");
  const tahanan = await db.tahanan.findFirst({ where: { pihakId: ts.id } });
  r = await k.penyidik.kirim(hal, (f) => f.includes(`value="${tahanan.id}"`) && f.includes('name="mulai"'), { mulai: lokal(new Date(Date.now() - 3600_000)), lokasi: "Rutan Bareskrim", dokumenId: spHan.id });
  cek(!galat(r.html) && (await db.tahapTahanan.count({ where: { tahananId: tahanan.id } })) === 2, "tetapkan penahanan dalam masa penangkapan");
  r = await k.penyidik.req(hal);
  cek(/H-1[89]/.test(r.html) && r.html.includes("Ajukan perpanjangan") && r.html.includes("Batas maksimum"), "sisa hari penahanan & batas maksimum tampil");

  r = await k.penyidik.kirim(hal, (f) => f.includes(`value="${tahanan.id}"`) && f.includes('name="nomorSurat"'), { nomorSurat: "B/55/XII/2026/Siber", alasan: "Masih menunggu hasil pemeriksaan laboratorium forensik digital" });
  const aj = await db.pengajuanPerpanjangan.findFirst({ where: { tahananId: tahanan.id } });
  cek(/Pengajuan perpanjangan tercatat/.test(ok(r) || "") && aj?.ditujukan === "PENUNTUT_UMUM", "ajukan perpanjangan ke Penuntut Umum (TH-03)");
  r = await k.penyidik.req(`${hal}/surat/${aj.id}`);
  cek(r.status === 200 && /application\/pdf/.test(r.header.get("content-type")) && r.isi.subarray(0, 5).toString() === "%PDF-", "unduh surat permintaan perpanjangan (templat PDF)");
  cek((await db.auditLog.count({ where: { aksi: "UNDUH_SURAT_PERPANJANGAN", objekId: p.id } })) === 1, "unduhan surat tercatat di log audit");
  r = await k.penyidik.kirim(hal, (f) => f.includes(`value="${aj.id}"`), { keputusan: "DIKABULKAN", tanggalKeputusan: hariIni() });
  cek(/surat perpanjangan/.test(galat(r.html) || ""), "dikabulkan tanpa surat perpanjangan ditolak");

  r = await k.wassidik.req(hal);
  cek(r.status === 200 && r.html.includes("Dedi Kurniawan") && !r.mentah.includes('name="tahananId"'), "wassidik: lihat tanpa formulir");
  r = await k.mindik.req(hal);
  cek(r.status === 200 && r.mentah.includes('name="tahananId"'), "mindik: boleh mencatat tahanan (U)");
  r = await k["penyidik-um"].req(hal);
  cek(r.status === 404, "penyidik direktorat lain: 404");
  r = await k["penyidik-um"].req(`${hal}/surat/${aj.id}`);
  cek(r.status === 404, "surat perpanjangan perkara lain: 404");

  r = await k.kanit.req("/dasbor");
  cek(/1 tahanan aktif/.test(r.html), "dasbor: kartu batas penahanan terisi (RM-06)");
  r = await k.penyidik.req(`/perkara/${p.id}/rtls`);
  cek(/Masa tahanan T-\d+ berakhir/.test(r.html), "RTLS: batas penahanan tampil sebagai acuan tenggat");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
