/** Uji HTTP fase 10: registrasi barang bukti, label QR, serah terima ke gudang dengan pindai QR, foto, hak akses. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { createCanvas } = require(process.env.WEB + "/node_modules/@napi-rs/canvas");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const lokal = (d) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");

(async () => {
  const k = {};
  for (const n of ["penyidik", "mindik", "wassidik", "penyidik-um"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } } });
  const hal = `/perkara/${p.id}/barang-bukti`;
  await k.penyidik.kirim(`/perkara/${p.id}/berkas`, 'name="berkas"', { jenisKode: "BA_SITA", judul: "BA Sita HTTP", nomorSurat: "BA/SITA/1", tanggalDokumen: lokal(new Date()).slice(0, 10), berkas: { isi: Buffer.from("BA sita"), nama: "s.txt", mime: "text/plain" } });
  const sita = await db.dokumen.findFirst({ where: { perkaraId: p.id, judul: "BA Sita HTTP" } });

  let r = await k.penyidik.req(hal);
  cek(r.status === 200 && r.html.includes(">Barang bukti<") && r.html.includes("Registrasi barang bukti"), "tab Barang bukti + formulir registrasi");
  r = await k.penyidik.kirim(hal, 'name="kategoriKode"', { nama: "Flashdisk Sandisk 32GB", kategoriKode: "UMUM", jumlah: "1 buah", ciri: "Merah, tanpa label", disitaPada: lokal(new Date(Date.now() - 3600_000)), dokumenSitaId: sita.id, lokasiSimpan: "Ruang BB Unit 1" });
  const bb = await db.barangBukti.findFirst({ where: { perkaraId: p.id, nama: "Flashdisk Sandisk 32GB" } });
  cek(!galat(r.html) && bb && bb.pemegangId, "registrasi via formulir (BB-01)");
  r = await k.penyidik.req(hal);
  cek(r.html.includes(bb.label) && r.html.includes("utuh (1)"), "daftar: label & rantai utuh");

  r = await k.penyidik.req(`${hal}/${bb.id}/label`);
  cek(r.status === 200 && r.mentah.includes("<svg") && r.mentah.includes(`data-label="${bb.label}"`) && r.html.includes(`/bb/${bb.label}`), "label cetak berisi QR menuju halaman pindai");

  const c = createCanvas(40, 40); c.getContext("2d").fillRect(0, 0, 20, 20);
  r = await k.penyidik.kirim(`${hal}/${bb.id}`, 'name="foto"', { foto: { isi: c.toBuffer("image/png"), nama: "foto.png", mime: "image/png" } });
  const foto = await db.fotoBarangBukti.findFirst({ where: { barangBuktiId: bb.id } });
  cek(/Foto tersimpan/.test(r.html) && foto, "unggah foto barang bukti");
  r = await k.penyidik.req(`/api/bb/foto/${foto.id}`);
  cek(r.status === 200 && r.header.get("content-type") === "image/png", "foto tersaji dengan pemeriksaan hak");
  r = await k["penyidik-um"].req(`/api/bb/foto/${foto.id}`);
  cek(r.status === 404, "foto: direktorat lain 404");

  const mindik = await db.pengguna.findUnique({ where: { nrp: "mindik" } });
  r = await k.penyidik.kirim(`${hal}/${bb.id}`, 'name="tujuan"', { tujuan: "GUDANG", keId: mindik.id, lokasi: "Gudang BB Dittipidsiber" });
  const m = await db.mutasiBarangBukti.findFirst({ where: { barangBuktiId: bb.id, tujuan: "GUDANG" } });
  cek(!galat(r.html) && m?.status === "MENUNGGU_PENERIMA", "serah terima ke gudang menunggu konfirmasi penerima");

  r = await k.mindik.req("/bb");
  cek(r.status === 200 && r.html.includes("Pindai label"), "halaman pindai/cari label");
  r = await k.mindik.kirim("/bb", 'name="label"', { label: bb.label.toLowerCase() });
  cek(r.status === 303 && r.lokasi?.endsWith(`/bb/${bb.label}`), "ketik label → diarahkan ke halaman pindai");
  r = await k.mindik.req(`/bb/${bb.label}`);
  cek(r.status === 200 && r.html.includes("Serah terima kepada Anda"), "pindai QR oleh penerima: formulir terima tampil");
  r = await k.mindik.kirim(`/bb/${bb.label}`, 'name="mutasiId"');
  const s = await db.barangBukti.findUnique({ where: { id: bb.id } });
  const m2 = await db.mutasiBarangBukti.findUnique({ where: { id: m.id } });
  cek(s.pemegangId === mindik.id && m2.status === "SELESAI" && m2.labelDipindai, "diterima lewat pindai QR → pemegang gudang, label dipindai");

  r = await k.penyidik.req(`/bb/${bb.label}`);
  cek(r.status === 200 && r.html.includes("Tidak ada serah terima"), "pindai oleh bukan penerima: hanya info");
  r = await k["penyidik-um"].req(`/bb/${bb.label}`);
  cek(r.status === 404, "pindai label perkara direktorat lain: 404");
  r = await k.wassidik.req(`${hal}/${bb.id}`);
  cek(r.status === 200 && r.html.includes("Rantai penguasaan") && !r.mentah.includes('name="tujuan"'), "wassidik: rantai terlihat, tanpa formulir");
  r = await k.penyidik.req(`${hal}/${bb.id}`);
  cek(r.html.includes("Hanya pemegang saat ini"), "penyidik bukan pemegang lagi: tidak bisa menyerahkan");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
