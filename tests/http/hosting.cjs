/** Uji HTTP kesiapan hosting: endpoint cron (hPanel Cron Jobs) hanya jalan dengan CRON_SECRET; build standalone melayani aset. */
const { BASE, pencatat } = require("./_klien.cjs");
const { cek, selesai } = pencatat();
const RAHASIA = "uji-cron-rahasia-0123456789abcdef";

(async () => {
  let r = await fetch(`${BASE}/api/cron/pindai`);
  cek(r.status === 401, "cron tanpa kunci: 401");
  r = await fetch(`${BASE}/api/cron/pindai`, { headers: { authorization: "Bearer salah-salah-salah-salah-salah00" } });
  cek(r.status === 401, "cron dengan kunci salah: 401");
  r = await fetch(`${BASE}/api/cron/pindai`, { headers: { authorization: `Bearer ${RAHASIA}` } });
  const j = await r.json().catch(() => ({}));
  cek(r.status === 200 && j.ok && ["rtls", "tahanan", "barangBukti", "ahli", "kiriman", "ocr"].every((k) => k in j.hasil && !j.hasil[k]?.galat), `cron dengan kunci benar: semua pemindaian jalan (${JSON.stringify(j.hasil ?? {}).slice(0, 120)})`);
  r = await fetch(`${BASE}/api/cron/pindai?kunci=${RAHASIA}`);
  cek(r.status === 200, "cron dengan ?kunci= (untuk perintah wget sederhana)");
  r = await fetch(`${BASE}/sw.js`);
  cek(r.status === 200 && /javascript/.test(r.headers.get("content-type") || ""), "aset public tersaji dari server standalone");
  r = await fetch(`${BASE}/api/kesehatan`);
  const k = await r.json().catch(() => ({}));
  cek(r.status === 200 && k.database === "ok" && k.kunciEnkripsi === "valid" && k.migrasi >= 15 && k.akunDemo >= 8 && k.modeDemo === false, `kesehatan: database, migrasi, akun demo, kunci (${JSON.stringify(k)})`);
  cek(!/postgres|password|neon|localhost/i.test(JSON.stringify(k)), "kesehatan tidak membocorkan URL/rahasia");
  selesai();
})();
