/** Klien HTTP uji: meniru browser tanpa JavaScript (form Server Action progresif) + login 2FA. */
const { authenticator } = require(process.env.WEB + "/node_modules/otplib");
const fs = require("node:fs");
const path = require("node:path");
// Rahasia 2FA akun uji disimpan agar login berikutnya (berkas uji lain) memakai verifikasi biasa
const FILE_RAHASIA = path.join(process.env.PENYIMPANAN_DIR || "/tmp", ".rahasia-2fa-uji.json");
const bacaRahasia = () => { try { return JSON.parse(fs.readFileSync(FILE_RAHASIA, "utf8")); } catch { return {}; } };
const BASE = process.env.BASE_UJI ?? "http://localhost:3100";
const SANDI = "Rahasia#2026Dev";
const dec = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (a, n) => (a.match(new RegExp(`\\s${n}="([^"]*)"`)) || [])[1];

function isiForm(html) {
  const fd = new FormData();
  for (const m of html.matchAll(/<input([^>]*)>/g)) {
    const a = m[1], n = attr(a, "name"); if (!n) continue;
    const t = attr(a, "type") || "text";
    if (((t === "checkbox" || t === "radio") && !/\schecked/.test(a)) || t === "submit" || t === "file") continue;
    fd.append(n, dec(attr(a, "value") ?? (t === "checkbox" ? "on" : "")));
  }
  for (const m of html.matchAll(/<textarea([^>]*)>([\s\S]*?)<\/textarea>/g)) { const n = attr(m[1], "name"); if (n) fd.append(n, dec(m[2])); }
  for (const m of html.matchAll(/<select([^>]*)>([\s\S]*?)<\/select>/g)) {
    const n = attr(m[1], "name"); if (!n) continue;
    const ops = [...m[2].matchAll(/<option([^>]*)>/g)];
    const sel = ops.find((o) => /\sselected/.test(o[1])) || ops[0];
    if (sel) fd.append(n, dec(attr(sel[1], "value") ?? ""));
  }
  return fd;
}

function klien() {
  let cookie = "";
  async function req(path, opts = {}) {
    const r = await fetch(BASE + path, { ...opts, redirect: "manual", headers: { ...(opts.headers || {}), cookie, origin: BASE } });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); if (kv.startsWith("bp_sesi=")) cookie = kv.endsWith("=") ? "" : kv; }
    const jenis = r.headers.get("content-type") || "";
    const biner = !/text|html|json/.test(jenis);
    const isi = biner ? Buffer.from(await r.arrayBuffer()) : null;
    const mentah = biner ? "" : (await r.text()).replace(/<!-- -->/g, "");
    // html = teks terdekode untuk pengecekan isi; mentah = HTML asli untuk mengurai formulir
    return { status: r.status, lokasi: r.headers.get("location"), header: r.headers, isi, mentah, html: dec(mentah) };
  }
  /** Kirim form di `path` yang memuat `penanda` (teks, atau fungsi f(htmlForm) → boolean). Nilai {isi, nama, mime} = file. */
  async function kirim(path, penanda, isian = {}) {
    const hal = await req(path);
    const form = hal.mentah.split("<form").slice(1).map((f) => f.split("</form>")[0]).find((f) => (typeof penanda === "function" ? penanda(f) : f.includes(penanda)));
    if (!form) throw new Error(`Form dengan penanda "${penanda}" tidak ada di ${path} (status ${hal.status})`);
    const fd = isiForm(form);
    for (const [k, v] of Object.entries(isian)) {
      if (v && typeof v === "object" && "isi" in v) fd.set(k, new Blob([v.isi], { type: v.mime || "application/octet-stream" }), v.nama);
      else fd.set(k, v);
    }
    return req(path, { method: "POST", body: fd });
  }
  async function login(nrp) {
    const awal = await kirim("/login", "kataSandi", { nrp, kataSandi: SANDI });
    let r;
    if (awal.lokasi?.includes("/login/verifikasi")) {
      const rahasia = bacaRahasia()[nrp];
      if (!rahasia) throw new Error(`2FA ${nrp} sudah aktif tetapi rahasianya tidak tersimpan`);
      r = await kirim("/login/verifikasi", "kode", { kode: authenticator.generate(rahasia) });
    } else {
      const hal = await req("/login/aktifkan-2fa");
      const rahasia = hal.html.match(/font-mono text-xs[^>]*>([A-Z2-7]{16,})</)[1];
      r = await kirim("/login/aktifkan-2fa", "kode", { kode: authenticator.generate(rahasia) });
      fs.writeFileSync(FILE_RAHASIA, JSON.stringify({ ...bacaRahasia(), [nrp]: rahasia }));
    }
    if (!r.lokasi?.includes("/beranda")) throw new Error("login gagal " + nrp);
  }
  return { req, kirim, login };
}

function pencatat() {
  let gagal = 0;
  return {
    cek: (ok, pesan) => { console.log(`${ok ? "✓" : "✗"} ${pesan}`); if (!ok) gagal++; },
    selesai: () => { console.log(gagal ? `\n${gagal} uji HTTP GAGAL` : "\nSemua uji HTTP lulus"); process.exitCode = gagal ? 1 : 0; },
  };
}
// Pesan galat/sukses FormAksi: <p role="alert"><svg…/><span>teks</span></p>
const isiPesan = (html, pola) => (html.match(new RegExp(pola + '[^>]*>(?:<svg[\\s\\S]*?</svg>)?(?:<span>)?([^<]+)')) || [])[1];
const galat = (html) => isiPesan(html, 'role="alert"');
const sukses = (html) => isiPesan(html, "bg-emerald-50");

module.exports = { klien, pencatat, galat, sukses, BASE };
