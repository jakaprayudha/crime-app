/** Uji HTTP fase 14: penutupan & praperadilan, pelimpahan, room pendukung, laporan + Excel bertanda air, PDF bertanda air, mode luring. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { PDFDocument } = require(process.env.WEB + "/node_modules/pdf-lib");
const { klien, pencatat, BASE } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const bulan = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

(async () => {
  const k = {};
  for (const n of ["penyidik", "penyidik2", "kasubdit", "wassidik", "penyidik-eksus", "penyidik-um"]) { k[n] = klien(); await k[n].login(n); }
  const p103 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } } });
  const p101 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/101/" } } });

  let r = await k.penyidik.req(`/perkara/${p103.id}/penutupan`);
  cek(r.status === 200 && r.html.includes("Keadilan restoratif (B-10)") && r.html.includes("Catat permohonan praperadilan") && !r.html.includes("Ajukan pelimpahan"), "tab Penutupan: RJ, praperadilan; penyidik tanpa pelimpahan");
  r = await k.kasubdit.req(`/perkara/${p103.id}/penutupan`);
  cek(r.status === 200 && r.html.includes("Ajukan pelimpahan ke room lain"), "kasubdit: formulir pelimpahan (RM-05)");

  const pr = await db.praperadilan.findFirst({ include: { perkara: { include: { unit: true } } } });
  const pemilik = pr.perkara.unit.kode.endsWith("U1") ? "penyidik" : "penyidik2";
  r = await k[pemilik].req(`/perkara/${pr.perkaraId}/penutupan/paket/${pr.id}`);
  const pdf = r.status === 200 ? await PDFDocument.load(r.isi) : null;
  cek(pdf && /Diunduh oleh .* — RAHASIA/.test(pdf.getKeywords() || ""), "paket jawaban praperadilan: PDF bertanda air pengunduh");
  r = await k["penyidik-um"].req(`/perkara/${pr.perkaraId}/penutupan/paket/${pr.id}`);
  cek(r.status === 404, "paket praperadilan: direktorat lain 404");
  r = await k.penyidik.req(`/perkara/${p103.id}/kelengkapan/pdf`);
  cek(r.status === 200 && /Diunduh oleh Budi Santoso/.test((await PDFDocument.load(r.isi)).getKeywords() || ""), "PDF berkas bertanda air nama pengunduh");

  r = await k["penyidik-eksus"].req("/pendukung");
  cek(r.status === 200 && r.html.includes(p101.nomorLp), "room pendukung: daftar perkara lintas room (RM-04)");
  r = await k["penyidik-eksus"].req(`/pendukung/${p101.id}`);
  cek(r.status === 200 && r.html.includes("hanya baca") && r.html.includes("KRONOLOGIS PERKARA"), "room pendukung: tampilan terbatas");
  r = await k["penyidik-um"].req(`/pendukung/${p101.id}`);
  cek(r.status === 404, "bukan room pendukung: 404");

  r = await k.wassidik.req(`/laporan/wassidik?bulan=${bulan()}`);
  cek(r.status === 200 && r.html.includes("Laporan kepatuhan (Wassidik)"), "laporan Wassidik");
  r = await k.wassidik.req("/laporan/ahli?dari=2026-01&sampai=2027-12");
  cek(r.status === 200 && r.html.includes("Forensik digital"), "laporan kinerja Ahli per bidang");
  r = await k.wassidik.req(`/laporan/unduh?jenis=wassidik&bulan=${bulan()}`);
  cek(r.status === 200 && r.isi.subarray(0, 2).toString() === "PK" && /spreadsheetml/.test(r.header.get("content-type")), "unduh Excel laporan (bertanda air)");
  r = await k.penyidik.req(`/laporan/unduh?jenis=wassidik&bulan=${bulan()}`);
  cek(r.status === 404, "penyidik: Excel laporan Wassidik ditolak");

  r = await k.penyidik.req("/luring");
  cek(r.status === 200 && r.html.includes("Mode luring"), "halaman mode luring");
  r = await k.penyidik.req("/api/luring/data");
  const data = JSON.parse(r.html);
  const p = data.perkara.find((x) => x.id === p103.id);
  cek(r.status === 200 && p && p.unsur.length, "data luring diunduh (perkara yang dapat diubah)");
  const kirim = async (kunci) => { const fd = new FormData(); fd.set("draf", JSON.stringify({ kunci, jenis: "KRONOLOGIS", perkaraId: p.id, dasar: data.diunduhPada, entri: { jalur: "PERISTIWA", waktuMulai: "2026-11-02T22:00", tempat: "Rumah terlapor", perbuatan: "Terlapor membuat akun palsu untuk menyebarkan tuduhan", pihakIds: [p.pihak[0].id], unsurIds: [p.unsur[0].unsur[0].id], sumber: [] } })); return k.penyidik.req("/api/luring/sinkron", { method: "POST", body: fd }); };
  r = await kirim("http-luring-000000000001");
  cek(r.status === 200 && JSON.parse(r.html).status === "DITERIMA", "sinkron draf luring → diterima");
  r = await kirim("http-luring-000000000001");
  cek(r.status === 200 && JSON.parse(r.html).status === "SUDAH", "sinkron ulang → tidak digandakan");
  r = await k.wassidik.req("/api/luring/data");
  cek(r.status === 403, "wassidik: data luring ditolak");
  const sw = await fetch(`${BASE}/sw.js`);
  cek(sw.status === 200 && (await sw.text()).includes("berkas-luring"), "service worker tersedia tanpa sesi");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
