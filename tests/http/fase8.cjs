/** Uji HTTP fase 8: angka di dasbor = jumlah di daftar perkara (US-06) untuk tiap peran; laporan bulanan & CSV. */
const { klien, pencatat } = require("./_klien.cjs");
const { cek, selesai } = pencatat();

const jumlahDaftar = (html) => Number((html.match(/data-jumlah-daftar="(\d+)"/) || [])[1]);

(async () => {
  for (const nrp of ["penyidik", "kanit", "kasubdit", "direktur", "wassidik", "penyidik-um"]) {
    const k = klien(); await k.login(nrp);
    const r = await k.req("/dasbor");
    const kartu = [...r.mentah.matchAll(/data-kartu="(\w+)" data-jumlah="(\d+)"/g)].map((m) => [m[1], Number(m[2])]);
    const unit = [...r.mentah.matchAll(/<a[^>]*data-unit="[^"]+"[^>]*>/g)].map((m) => [m[0].match(/href="([^"]+)"/)[1].replace(/&amp;/g, "&"), Number(m[0].match(/data-jumlah="(\d+)"/)[1])]);
    cek(r.status === 200 && kartu.length === 9 && (["penyidik", "kanit", "penyidik-um"].includes(nrp) || unit.length >= 2), `${nrp}: dasbor tampil (${kartu.length} kartu, ${unit.length} baris room)`);
    const beda = [];
    for (const [k2, n] of kartu) {
      const d = await k.req(k2 === "SEMUA" ? "/perkara" : `/perkara?status=${k2}`);
      if (jumlahDaftar(d.mentah) !== n) beda.push(`${k2}: dasbor ${n} ≠ daftar ${jumlahDaftar(d.mentah)}`);
    }
    for (const [href, n] of unit) {
      const d = await k.req(href);
      if (jumlahDaftar(d.mentah) !== n) beda.push(`${href}: dasbor ${n} ≠ daftar ${jumlahDaftar(d.mentah)}`);
    }
    cek(beda.length === 0, `${nrp}: semua angka dasbor = jumlah di daftar perkara${beda.length ? " — " + beda.join("; ") : ""}`);
    if (nrp === "kasubdit") {
      const l = await k.req("/dasbor/laporan?bulan=2026-12");
      cek(l.status === 200 && l.html.includes("Laporan bulanan") && /data-baris="Total"/.test(l.mentah), "kasubdit: laporan bulanan");
      const c = await k.req("/dasbor/laporan/csv?bulan=2026-12");
      cek(c.status === 200 && /text\/csv/.test(c.header.get("content-type")) && c.html.includes('"Total"'), "laporan bulanan CSV");
      const s = await k.req("/dasbor/laporan/csv?bulan=2026-13");
      cek(s.status === 400, "bulan tidak valid ditolak");
    }
  }
  const m = klien(); await m.login("mindik");
  cek((await m.req("/dasbor")).status === 307 && (await m.req("/dasbor/laporan/csv?bulan=2026-12")).status === 404, "mindik: dasbor & laporan ditolak");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; });
