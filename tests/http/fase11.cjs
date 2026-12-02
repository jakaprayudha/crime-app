/** Uji HTTP fase 11: permintaan Ahli dari formulir → persetujuan → surat & bahan → portal Ahli (terima, jawab, BAP) → hak akses. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { PDFDocument } = require(process.env.WEB + "/node_modules/pdf-lib");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const hariIni = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

(async () => {
  const k = {};
  for (const n of ["penyidik", "kanit", "mindik", "ahli", "penyidik-um", "wassidik"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } } });
  const unsur = (await db.perkaraPasal.findFirst({ where: { perkaraId: p.id }, include: { pasalVersi: { include: { unsur: { orderBy: { urutan: "asc" } } } } } })).pasalVersi.unsur;
  const andi = await db.ahli.findFirst({ where: { nama: "Dr. Andi Wijaya" } });
  const tab = `/perkara/${p.id}/ahli`;

  let r = await k.penyidik.req("/ahli");
  cek(r.status === 200 && r.html.includes("Direktori Ahli") && r.html.includes("Dr. Andi Wijaya") && r.html.includes("kedaluwarsa"), "direktori Ahli + status sertifikasi");
  r = await k.penyidik.req(tab);
  cek(r.status === 200 && r.html.includes("Minta keterangan Ahli") && r.html.includes("(saran)"), "tab Ahli + saran bidang dari pasal");
  const payload = JSON.stringify({ ahliId: andi.id, bidangKode: "FORENSIK_DIGITAL", alasan: "Perlu memastikan akun pengunggah dan keaslian tangkapan layar unggahan", biaya: "", tindakanRtlsId: "", pertanyaan: [{ teks: "Siapa pemilik akun yang mengunggah konten tersebut?", unsurIds: [unsur[0].id] }] });
  r = await k.penyidik.kirim(tab, 'name="payload"', { payload: JSON.stringify({ ...JSON.parse(payload), pertanyaan: [{ teks: "Pertanyaan tanpa unsur pasal sama sekali", unsurIds: [] }] }) });
  cek(/belum ditautkan ke unsur/.test(galat(r.html) || ""), "US-04: pertanyaan tanpa unsur ditolak");
  r = await k.penyidik.kirim(tab, 'name="payload"', { payload });
  const x = await db.permintaanAhli.findFirst({ where: { perkaraId: p.id }, orderBy: { nomor: "desc" } });
  cek(!galat(r.html) && x?.status === "MENUNGGU_PERSETUJUAN" && x.tindakanRtlsId, "ajukan permintaan via formulir (+ tindakan RTLS)");
  const det = `${tab}/${x.id}`;
  r = await k.kanit.kirim(det, 'name="keputusan"', { keputusan: "setuju" });
  cek((await db.permintaanAhli.findUnique({ where: { id: x.id } })).status === "DISETUJUI", "Kanit menyetujui via formulir");

  const bap = await db.dokumen.findFirst({ where: { perkaraId: p.id, status: "AKTIF" } });
  r = await k.penyidik.kirim(det, 'name="bahan"', { bahan: `dok:${bap.id}` });
  cek(/Bahan ditambahkan/.test(r.html), "tambah bahan dokumen");
  await k.penyidik.kirim(`/perkara/${p.id}/berkas`, 'name="berkas"', { jenisKode: "SURAT_PERMINTAAN_AHLI", judul: "Surat Ahli HTTP", nomorSurat: "B/91/XII/2026", tanggalDokumen: hariIni(), berkas: { isi: Buffer.from("surat"), nama: "s.txt", mime: "text/plain" } });
  const surat = await db.dokumen.findFirst({ where: { perkaraId: p.id, judul: "Surat Ahli HTTP" } });
  r = await k.mindik.kirim(det, 'name="nomorSurat"', { nomorSurat: "B/91/XII/2026", dokumenSuratId: surat.id });
  cek((await db.permintaanAhli.findUnique({ where: { id: x.id } })).status === "DIMINTA", "Mindik mengirim surat (portal Ahli terbuka)");

  r = await k.ahli.req("/portal-ahli");
  cek(r.status === 200 && r.html.includes(p.nomorLp), "portal Ahli: daftar permintaan miliknya");
  const portal = `/portal-ahli/${x.id}`;
  await k.ahli.kirim(portal, ">Terima permintaan<");
  await k.ahli.kirim(portal, ">Mulai pemeriksaan bahan<");
  r = await k.ahli.req(portal);
  const bahan = await db.bahanAhli.findFirst({ where: { permintaanId: x.id } });
  cek(r.html.includes("Bahan yang dikirim kepada Anda") && r.html.includes(`/api/portal-ahli/bahan/${bahan.id}`), "portal: bahan & tautan unduh");
  r = await k.ahli.req(`/api/portal-ahli/bahan/${bahan.id}`);
  cek(r.status === 200 && /^[0-9a-f]{64}$/.test(r.header.get("x-sha256") || ""), "Ahli mengunduh bahan (hash diperiksa)");
  r = await k.penyidik.req(`/api/portal-ahli/bahan/${bahan.id}`);
  cek(r.status === 404, "selain Ahli tujuan: bahan 404");
  const q = await db.pertanyaanAhli.findFirst({ where: { permintaanId: x.id } });
  r = await k.ahli.kirim(portal, (f) => f.includes(`value="${q.id}"`), { jawaban: "Akun terdaftar atas nomor ponsel milik terlapor berdasarkan data penyedia." });
  cek(/Jawaban tersimpan/.test(r.html), "Ahli menjawab pertanyaan");
  const pdf = await PDFDocument.create(); pdf.addPage();
  r = await k.ahli.kirim(portal, 'name="pernyataan"', { berkas: { isi: Buffer.from(await pdf.save()), nama: "bap-ahli.pdf", mime: "application/pdf" }, pernyataan: "on" });
  const y = await db.permintaanAhli.findUnique({ where: { id: x.id } });
  const t = await db.tindakanRtls.findUnique({ where: { id: y.tindakanRtlsId } });
  cek(y.status === "BAP_SELESAI" && y.bapDokumenId && t.persetujuan === "DISETUJUI" && t.status === "SELESAI", "unggah BAP di portal → selesai, RTLS tertutup otomatis");
  cek((await db.buktiUnsur.count({ where: { dokumenId: y.bapDokumenId, unsurId: unsur[0].id, jenis: "KETERANGAN_AHLI" } })) === 1, "jawaban tertaut ke unsur di matriks (A-05)");

  r = await k.ahli.req(`/perkara/${p.id}`);
  cek(r.status === 307, "Ahli tidak dapat membuka perkara di luar portal");
  r = await k.ahli.req(`/api/portal-ahli/bahan/${bahan.id}`);
  cek(r.status === 404, "akses bahan ditutup setelah BAP selesai");
  r = await k["penyidik-um"].req(det);
  cek(r.status === 404, "penyidik direktorat lain: 404");
  r = await k.wassidik.req(det);
  cek(r.status === 200 && !r.mentah.includes('name="bahan"'), "wassidik: lihat tanpa formulir");
  cek((await db.auditLog.count({ where: { aksi: "AHLI_AKSES_BAHAN", objekId: bap.id } })) >= 1, "akses Ahli tercatat di log audit");
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
