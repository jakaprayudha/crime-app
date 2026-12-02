/** Uji HTTP fase 13: tab Hak pihak, jadwal pemeriksaan + peringatan, rekaman, laporan kepatuhan Wassidik (US-08). */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const lokal = (d) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");
const bulan = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

(async () => {
  const k = {};
  for (const n of ["penyidik", "kasubdit", "wassidik", "penyidik-um"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } } });
  const hal = `/perkara/${p.id}/hak`;
  let r = await k.penyidik.req(hal);
  cek(r.status === 200 && r.html.includes("Hak para pihak") && r.html.includes("Jadwalkan pemeriksaan") && r.html.includes("diversi"), "tab Hak pihak: pemeriksaan, profil, diversi");
  const ts = await db.pihak.findFirst({ where: { perkaraId: p.id, nama: "John Carter" } });
  r = await k.penyidik.kirim(hal, 'name="lokasi"', { pihakId: ts.id, jadwal: lokal(new Date()), lokasi: "Ruang periksa 2" });
  cek(/dijadwalkan\. ⚠ .*tanpa advokat/.test(r.html), "jadwal tersangka tanpa advokat → peringatan (HK-02)");
  const sesi = await db.sesiPemeriksaan.findFirst({ where: { perkaraId: p.id, rekamanKunci: { not: null } } });
  r = await k.penyidik.req(`${hal}/${sesi.id}`);
  cek(r.status === 200 && r.html.includes("HK-01 Pemberitahuan hak") && r.html.includes(`/api/rekaman/${sesi.id}`), "detail pemeriksaan + tautan rekaman");
  r = await k.penyidik.req(`/api/rekaman/${sesi.id}`);
  cek(r.status === 200 && r.header.get("content-type") === "video/mp4" && r.header.get("x-sha256") === sesi.rekamanSha256, "rekaman tersaji dengan verifikasi hash (HK-03)");
  r = await k["penyidik-um"].req(`/api/rekaman/${sesi.id}`);
  cek(r.status === 404, "rekaman: direktorat lain 404");
  r = await k.kasubdit.req(hal);
  cek(r.status === 200 && !r.mentah.includes('name="lokasi"'), "kasubdit: hak pihak hanya baca");
  r = await k.wassidik.req(`/laporan/kepatuhan?bulan=${bulan()}`);
  cek(r.status === 200 && /data-tanpa-advokat="[1-9]/.test(r.mentah) && /data-tanpa-rekaman="[1-9]/.test(r.mentah), "laporan kepatuhan: tanpa advokat & tanpa rekaman per room (US-08)");
  r = await k.wassidik.req(`/laporan/kepatuhan/csv?bulan=${bulan()}`);
  cek(r.status === 200 && r.html.includes('"Tanpa advokat"'), "laporan kepatuhan CSV");
  r = await k.penyidik.req("/laporan/kepatuhan");
  cek(r.status === 307, "penyidik: laporan kepatuhan ditolak");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
