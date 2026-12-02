/** Uji HTTP fase 12: panel kontradiksi, saran RTLS (ajukan), RTLS massal dari notulen gelar, draf resume otomatis. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const hari = (n) => new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);

(async () => {
  const k = {};
  for (const n of ["penyidik2", "penyidik", "kasubdit"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/102/" } } });
  const u = await db.pengguna.findUnique({ where: { nrp: "penyidik2" } });

  let r = await k.penyidik2.req(`/perkara/${p.id}/kronologis`);
  cek(r.status === 200 && r.html.includes("Kontradiksi terdeteksi") && r.html.includes("Bukan kontradiksi"), "panel kontradiksi (K-02) di kronologis");
  r = await k.penyidik2.kirim(`/perkara/${p.id}/kronologis`, "Periksa ulang");
  cek(/Pemeriksaan selesai/.test(r.html), "periksa ulang kontradiksi via tombol");

  r = await k.penyidik2.req(`/perkara/${p.id}/rtls`);
  cek(r.html.includes("Saran tindakan dari sistem") && r.html.includes("[Saran sistem]"), "panel saran RTLS berlabel saran (R-01)");
  const sebelum = await db.tindakanRtls.count({ where: { perkaraId: p.id } });
  r = await k.penyidik2.kirim(`/perkara/${p.id}/rtls`, (f) => f.includes('name="kode"'));
  cek(!galat(r.html) && (await db.tindakanRtls.count({ where: { perkaraId: p.id } })) === sebelum + 1, "ajukan saran → tindakan baru (menunggu persetujuan)");
  r = await k.kasubdit.req(`/perkara/${p.id}/rtls`);
  cek(r.status === 200 && !r.html.includes("Saran tindakan dari sistem"), "kasubdit: tanpa panel saran (bukan pengubah)");

  const payload = JSON.stringify({ dokumenId: "", butir: [{ teks: "Periksa ulang saksi kepala cabang soal jam login", pjId: u.id, tenggat: hari(6) }] });
  r = await k.penyidik2.kirim(`/perkara/${p.id}/rtls/gelar`, 'name="payload"', { payload });
  cek(/1 tindakan RTLS dibuat dari notulen gelar/.test(r.html), "RTLS massal dari notulen gelar (R-06)");
  r = await k.penyidik.req(`/perkara/${p.id}/rtls/gelar`);
  cek(r.status === 404, "penyidik unit lain: halaman gelar 404");

  r = await k.penyidik2.kirim(`/perkara/${p.id}/resume`, ">Susun ulang draf otomatis (versi baru)<");
  cek(/Draf otomatis versi \d+ disusun/.test(r.html), "susun draf resume otomatis (B-09)");
  r = await k.penyidik2.req(`/perkara/${p.id}/resume`);
  cek(r.html.includes("draf otomatis") && r.html.includes("DRAF OTOMATIS"), "draf berlabel otomatis & penanda draf");
  r = await k.penyidik2.kirim(`/perkara/${p.id}/resume`, "Finalkan");
  cek(/harus ditinjau/.test(galat(r.html) || ""), "draf otomatis tidak bisa langsung difinalkan");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
