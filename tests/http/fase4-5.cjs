/** Uji HTTP fase 4–5: berkas & dokumen (unggah, OCR latar belakang, unduh, integritas) dan kronologis (formulir, saringan, ekspor). */
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { PDFDocument, StandardFonts } = require(process.env.WEB + "/node_modules/pdf-lib");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));

async function pdfTeks(baris) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const hal = pdf.addPage([600, 800]);
  baris.forEach((b, i) => hal.drawText(b, { x: 50, y: 740 - i * 24, size: 13, font }));
  return Buffer.from(await pdf.save());
}

(async () => {
  const k = {};
  for (const n of ["penyidik-um", "penyidik", "mindik", "kasubdit-um", "ahli", "wassidik"]) { k[n] = klien(); await k[n].login(n); }
  const p106 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/106/" } } });
  const p101 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/101/" } } });
  const berkas = `/perkara/${p106.id}/berkas`;

  // ── Berkas & unggah ──
  let r = await k["penyidik-um"].req(berkas);
  cek(r.status === 200 && ["1. Sampul & daftar isi", "4. Kronologis perkara", "10. Riwayat P-19"].every((s) => r.html.includes(s)), "halaman berkas menampilkan 10 bagian");
  cek(r.html.includes("Unggah dokumen"), "penyidik unit pemilik: formulir unggah tersedia");
  r = await k["kasubdit-um"].req(berkas);
  cek(r.status === 200 && !r.html.includes("Unggah dokumen"), "kasubdit: berkas terbaca, tanpa formulir unggah");

  const isi = await pdfTeks(["SURAT PERINTAH PENYIDIKAN", "Nomor: SP.Sidik/88/XII/2025/Dittipidum", "Jakarta, 24 Desember 2025"]);
  r = await k["penyidik-um"].kirim(berkas, 'name="berkas"', { jenisKode: "SPRINDIK", judul: "Sprindik HTTP", berkas: { isi, nama: "sprindik.pdf", mime: "application/pdf" } });
  cek(/Dokumen tersimpan\. OCR berjalan/.test(r.html), "unggah PDF via formulir multipart");
  const dok = await db.dokumen.findFirst({ where: { perkaraId: p106.id, judul: "Sprindik HTTP" }, include: { versi: true } });
  const versi = dok.versi[0];
  let status = versi.statusOcr;
  for (let i = 0; i < 60 && status !== "SELESAI" && status !== "GAGAL"; i++) { await tunggu(500); status = (await db.dokumenVersi.findUnique({ where: { id: versi.id } })).statusOcr; }
  cek(status === "SELESAI", `OCR selesai di latar belakang setelah respons (after) → ${status}`);
  const setelahOcr = await db.dokumen.findUnique({ where: { id: dok.id }, include: { entriOtomatis: true } });
  cek(setelahOcr.nomorSurat === "SP.Sidik/88/XII/2025/Dittipidum" && setelahOcr.entriOtomatis, "nomor dari OCR + entri kronologis penanganan otomatis");

  r = await k["penyidik-um"].kirim(berkas, 'name="berkas"', { jenisKode: "LAINNYA", judul: "File palsu", berkas: { isi: Buffer.from("<html><script>alert(1)</script></html>"), nama: "palsu.pdf" } });
  cek(/tidak didukung/.test(galat(r.html) || ""), "file HTML yang menyamar sebagai PDF ditolak");

  r = await k["penyidik-um"].req(`/perkara/${p106.id}/dokumen/${dok.id}`);
  cek(r.status === 200 && r.html.includes(versi.sha256) && r.html.includes("teks tersedia") && r.html.includes("Jejak audit"), "detail dokumen: SHA-256, status teks, jejak audit");

  // ── Unduh & integritas ──
  r = await k["penyidik-um"].req(`/api/dokumen/${versi.id}?unduh=1`);
  cek(r.status === 200 && Buffer.compare(r.isi, isi) === 0 && r.header.get("x-sha256") === versi.sha256 && /attachment/.test(r.header.get("content-disposition")), "unduh: byte identik, header SHA-256, attachment");
  cek(/sandbox/.test(r.header.get("content-security-policy") || "") && r.header.get("x-content-type-options") === "nosniff", "unduh: CSP sandbox + nosniff");
  cek((await db.auditLog.count({ where: { aksi: "UNDUH_DOKUMEN", objekId: dok.id } })) === 1, "unduhan tercatat di log audit");
  r = await k.mindik.req(`/api/dokumen/${versi.id}`);
  cek(r.status === 404, "mindik (direktorat lain): unduh 404");
  r = await k.penyidik.req(`/api/dokumen/${versi.id}`);
  cek(r.status === 404, "penyidik unit lain: unduh 404");
  r = await k.wassidik.req(`/api/dokumen/${versi.id}`);
  cek(r.status === 200, "wassidik: bisa melihat (hanya baca)");
  const tanpa = klien();
  r = await tanpa.req(`/api/dokumen/${versi.id}`);
  cek(r.status === 307 || r.status === 401, "tanpa login: ditolak");

  const lokasi = path.join(process.env.PENYIMPANAN_DIR, versi.sha256.slice(0, 2), versi.sha256.slice(2, 4), `${versi.sha256}.bpf`);
  const asli = await readFile(lokasi);
  const rusak = Buffer.from(asli); rusak[100] ^= 0xff;
  await writeFile(lokasi, rusak);
  r = await k["penyidik-um"].req(`/api/dokumen/${versi.id}`);
  cek(r.status === 409 && /Integritas/.test(r.html), "file dirusak di disk → 409, tidak disajikan");
  cek((await db.auditLog.count({ where: { aksi: "INTEGRITAS_GAGAL", objekId: dok.id } })) === 1, "kegagalan integritas tercatat");
  await writeFile(lokasi, asli);

  r = await k.mindik.req(`/perkara/${p101.id}/berkas`);
  cek(r.status === 200 && r.html.includes("Tampilan Mindik") && !r.html.includes("/dokumen/"), "mindik: berkas hanya sampul & daftar isi");

  // ── Kronologis ──
  const kron = `/perkara/${p106.id}/kronologis`;
  r = await k["penyidik-um"].req(kron);
  cek(r.status === 200 && r.html.includes("Tempus delicti") && r.html.includes("Tambah entri"), "halaman kronologis + formulir");
  const pihak = await db.pihak.findFirst({ where: { perkaraId: p106.id } });
  const pp = await db.perkaraPasal.findFirst({ where: { perkaraId: p106.id }, include: { pasalVersi: { include: { unsur: { orderBy: { urutan: "asc" } } } } } });
  const payload = JSON.stringify({ jalur: "PERISTIWA", waktuMulai: "2025-12-20T01:30", waktuSelesai: "", perkiraan: true, tempat: "Rumah korban", lintang: "", bujur: "", perbuatan: "Pelaku membawa laptop keluar melalui pintu belakang", pihakIds: [pihak.id], unsurIds: [pp.pasalVersi.unsur[0].id], sumber: [] });
  r = await k["penyidik-um"].kirim(kron, 'name="payload"', { payload });
  cek(/Entri tersimpan \(belum didukung bukti\)/.test(r.html), "tambah entri via formulir → belum didukung bukti");
  r = await k["penyidik-um"].req(`${kron}?keyakinan=BELUM_DIDUKUNG`);
  cek(r.html.includes("membawa laptop") && !r.html.includes("Diterbitkan Surat Perintah Penyidikan"), "saringan keyakinan");
  r = await k["penyidik-um"].req(`${kron}?jalur=PENANGANAN`);
  cek(r.html.includes("SP.Sidik/88/XII/2025") && !r.html.includes("membawa laptop"), "saringan jalur penanganan (entri otomatis)");
  r = await k["kasubdit-um"].req(kron);
  cek(r.status === 200 && !r.html.includes("Tambah entri"), "kasubdit: kronologis hanya baca");

  r = await k["penyidik-um"].req(`${kron}/ekspor?format=naratif`);
  cek(r.status === 200 && r.html.includes("KRONOLOGIS PERKARA") && r.html.includes("(Belum didukung bukti.)") && /attachment/.test(r.header.get("content-disposition")), "ekspor naratif");
  r = await k["penyidik-um"].req(`${kron}/ekspor?format=csv`);
  cek(r.status === 200 && /text\/csv/.test(r.header.get("content-type")), "ekspor CSV");
  r = await k.mindik.req(`/perkara/${p101.id}/kronologis/ekspor?format=naratif`);
  cek(r.status === 404, "mindik: ekspor kronologis ditolak");
  r = await k.ahli.req(`/perkara/${p101.id}/kronologis`);
  cek(r.status === 307, "ahli: kronologis ditolak");
  cek((await db.auditLog.count({ where: { aksi: "EKSPOR_KRONOLOGIS", objekId: p106.id } })) === 2, "ekspor tercatat di log audit");

  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
