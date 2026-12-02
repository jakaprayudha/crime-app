/** Uji HTTP fase 15: webhook instansi bertanda tangan, tab Integrasi (Dukcapil, kiriman, simulasi balasan → terapkan), halaman status. */
const crypto = require("node:crypto");
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat, galat, BASE } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const ttd = (i, waktu, body) => crypto.createHmac("sha256", `simulasi-${i}`).update(`${waktu}.${body}`).digest("hex");

(async () => {
  const k = {};
  for (const n of ["penyidik", "wassidik"]) { k[n] = klien(); await k[n].login(n); }
  const p101 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/101/" } } });
  const tab = `/perkara/${p101.id}/integrasi`;

  const body = JSON.stringify({ jenis: "HASIL_UJI", nomorLp: p101.nomorLp, data: { judul: "Hasil uji webhook", tanggal: "2026-12-03" } }), waktu = new Date().toISOString();
  let w = await fetch(`${BASE}/api/integrasi/masuk/labfor`, { method: "POST", body, headers: { "Content-Type": "application/json", "X-Waktu": waktu, "X-Tanda-Tangan": "00".repeat(32) } });
  cek(w.status === 401, "webhook: tanda tangan salah ditolak (401)");
  w = await fetch(`${BASE}/api/integrasi/masuk/labfor`, { method: "POST", body, headers: { "Content-Type": "application/json", "X-Waktu": waktu, "X-Tanda-Tangan": ttd("LABFOR", waktu, body) } });
  cek(w.status === 202, "webhook: pesan bertanda tangan sah diterima & ditahan (202)");
  w = await fetch(`${BASE}/api/integrasi/masuk/entah`, { method: "POST", body: "{}" });
  cek(w.status === 404, "webhook: instansi tidak dikenal 404");

  let r = await k.penyidik.req(tab);
  cek(r.status === 200 && r.html.includes("SIMULASI") && r.html.includes("Data masuk menunggu diterapkan") && r.html.includes("Dukcapil — verifikasi NIK"), "tab Integrasi: peringatan simulasi, data masuk, formulir");
  r = await k.penyidik.kirim(tab, 'name="pihakId"');
  cek(/Dukcapil: cocok/.test(r.html), "verifikasi NIK via formulir");
  const bb = await db.barangBukti.findFirst({ where: { perkaraId: p101.id } });
  r = await k.penyidik.kirim(tab, 'name="kiriman"', { kiriman: "LABFOR:PERMINTAAN_UJI", objekId: bb.id });
  cek(/Terkirim — referensi SIM-LABFOR-/.test(r.html), "kirim permintaan uji Labfor via formulir");
  const keluar = await db.pesanIntegrasi.findFirst({ where: { instansi: "LABFOR", arah: "KELUAR", perkaraId: p101.id }, orderBy: { dibuatPada: "desc" } });
  r = await k.penyidik.kirim(tab, (f) => f.includes(`value="${keluar.id}"`) && f.includes("Simulasikan balasan"));
  const masuk = await db.pesanIntegrasi.findFirst({ where: { terkaitId: keluar.id } });
  cek(!galat(r.html) && masuk?.status === "DITERIMA", "simulasi balasan Labfor diterima");
  r = await k.penyidik.kirim(tab, (f) => f.includes(`value="${masuk.id}"`) && f.includes("Terapkan ke perkara"));
  cek((await db.pesanIntegrasi.findUnique({ where: { id: masuk.id } })).status === "DITERAPKAN" && (await db.dokumen.count({ where: { perkaraId: p101.id, jenisKode: "HASIL_LAB", judul: { contains: "simulasi" } } })) >= 1, "terapkan → dokumen hasil lab masuk berkas");
  r = await k.wassidik.req("/integrasi");
  cek(r.status === 200 && r.html.includes("Dukcapil") && r.html.includes("simulasi"), "halaman status integrasi (Wassidik)");
  r = await k.penyidik.req("/integrasi");
  cek(r.status === 307, "penyidik: halaman status integrasi ditolak");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
