/** Uji HTTP fase 6–7: kelengkapan (matriks, formil, kirim terkunci, PDF) dan RTLS (persetujuan, bukti, tenggat) + notifikasi. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat, galat } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const hari = (n) => new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ok = (r) => (r.html.match(/bg-green-50[^>]*>([^<]+)/) || [])[1];

(async () => {
  const k = {};
  for (const n of ["penyidik", "kanit", "kasubdit", "penyidik-um", "mindik", "wassidik"]) { k[n] = klien(); await k[n].login(n); }
  const p = await db.perkara.findFirst({ where: { nomorLp: { contains: "/103/" } }, include: { unit: true } });
  const unsur = (await db.perkaraPasal.findMany({ where: { perkaraId: p.id }, include: { pasalVersi: { include: { unsur: { orderBy: { urutan: "asc" } } } } } })).flatMap((x) => x.pasalVersi.unsur);
  const kel = `/perkara/${p.id}/kelengkapan`, rtls = `/perkara/${p.id}/rtls`;
  cek(p.unit.kode === "BARESKRIM.SIBER.S1.U1" && unsur.length >= 2, `perkara 103 di unit penyidik & kanit (${unsur.length} unsur)`);

  // ── Kelengkapan ──
  let r = await k.penyidik.req(kel);
  cek(r.status === 200 && r.html.includes("Matriks unsur × alat bukti") && r.html.includes("Checklist kelengkapan"), "halaman kelengkapan: matriks + checklist");
  cek(/aria-disabled="true"[^>]*>Kirim berkas/.test(r.html) && r.html.includes("Ada unsur dengan < 2 alat bukti"), "tombol kirim nonaktif + alasan (US-07)");
  cek(!r.mentah.split("<form").slice(1).some((f) => f.split("</form>")[0].includes(">Kirim berkas<")), "tidak ada formulir kirim selama belum lengkap");
  cek(r.html.includes(">Kelengkapan<") && r.html.includes(">RTLS<"), "tab Kelengkapan & RTLS tampil");
  r = await k.mindik.req(kel);
  cek(r.status === 307, "mindik: halaman kelengkapan ditolak");
  r = await k["penyidik-um"].req(kel);
  cek(r.status === 404, "penyidik direktorat lain: 404");

  r = await k.penyidik.kirim(`/perkara/${p.id}/berkas`, 'name="berkas"', { jenisKode: "BA_AKUISISI", judul: "BA Akuisisi HTTP", nomorSurat: "BA/9/XII/2026", tanggalDokumen: hari(0), berkas: { isi: Buffer.from("Berita acara akuisisi"), nama: "ba.txt", mime: "text/plain" } });
  r = await k.penyidik.kirim(`/perkara/${p.id}/berkas`, 'name="berkas"', { jenisKode: "BAP_AHLI", judul: "BAP Ahli HTTP", tanggalDokumen: hari(0), berkas: { isi: Buffer.from("BAP ahli ITE"), nama: "ahli.txt", mime: "text/plain" } });
  const [ba, ahli] = await Promise.all(["BA Akuisisi HTTP", "BAP Ahli HTTP"].map((judul) => db.dokumen.findFirst({ where: { perkaraId: p.id, judul } })));
  cek(ba && ahli, "dua dokumen alat bukti terunggah");

  const formTaut = (u) => (f) => f.includes(`value="${u}"`) && f.includes('name="halaman"');
  r = await k.penyidik.kirim(kel, formTaut(unsur[0].id), { dokumenId: ba.id, halaman: "2" });
  cek(/Alat bukti ditautkan/.test(ok(r) || ""), "tautkan alat bukti via formulir (jenis otomatis dari jenis dokumen)");
  r = await k.penyidik.kirim(kel, formTaut(unsur[0].id), { dokumenId: ahli.id });
  const b = await db.buktiUnsur.findMany({ where: { perkaraId: p.id, unsurId: unsur[0].id } });
  cek(b.length === 2 && b.some((x) => x.jenis === "BUKTI_ELEKTRONIK") && b.some((x) => x.jenis === "KETERANGAN_AHLI"), "unsur 1 → 2 alat bukti berbeda jenis");
  r = await k.kasubdit.req(kel);
  cek(r.status === 200 && !r.mentah.includes('name="halaman"'), "kasubdit: kelengkapan hanya baca");

  // ── Formil (B-04) ──
  const hDok = `/perkara/${p.id}/dokumen/${ba.id}`;
  r = await k.penyidik.req(hDok);
  cek(r.html.includes("Kelengkapan formil") && r.html.includes("belum lengkap"), "dokumen: status formil merah sebelum diperiksa");
  r = await k.penyidik.kirim(hDok, 'name="ditandatangani"', { ditandatangani: "on" });
  cek(/Pemeriksaan formil tersimpan/.test(ok(r) || "") && (await db.dokumen.findUnique({ where: { id: ba.id } })).ditandatangani, "periksa formil via formulir");
  r = await k.penyidik.req(`/perkara/${p.id}/berkas`);
  cek(r.html.includes(">lengkap<"), "berkas: kolom formil hijau");

  // ── PDF (B-07) ──
  r = await k.penyidik.req(`${kel}/pdf`);
  cek(r.status === 200 && /application\/pdf/.test(r.header.get("content-type")) && r.isi.subarray(0, 5).toString() === "%PDF-" && /^[0-9a-f]{64}$/.test(r.header.get("x-sha256") || "") && /attachment/.test(r.header.get("content-disposition")), "unduh PDF berkas (B-07)");
  cek((await db.auditLog.count({ where: { aksi: "EKSPOR_BERKAS_PDF", objekId: p.id } })) === 1, "ekspor PDF tercatat di log audit");
  r = await k.wassidik.req(`${kel}/pdf`);
  cek(r.status === 200, "wassidik: boleh mengunduh PDF (baca)");
  r = await k.mindik.req(`${kel}/pdf`);
  cek(r.status === 404, "mindik: PDF berkas ditolak");

  // ── RTLS ──
  r = await k.penyidik.req(`${rtls}?unsur=${unsur[1].id}`);
  cek(r.status === 200 && r.html.includes("Goal perkara") && r.html.includes("Tambah tindakan"), "halaman RTLS + formulir");
  r = await k.penyidik.kirim(rtls, 'name="tanggal"', { tanggal: hari(45) });
  cek(/Goal perkara tersimpan/.test(ok(r) || ""), "tetapkan goal perkara (target P-21)");
  r = await k.penyidik.kirim(`${rtls}?unsur=${unsur[1].id}`, 'name="tindakan"', { tindakan: "Periksa saksi ahli forensik digital atas unsur kedua" });
  cek(/aktif setelah disetujui/.test(ok(r) || ""), "ajukan tindakan RTLS (unsur terisi dari tautan matriks)");
  const t = await db.tindakanRtls.findFirst({ where: { perkaraId: p.id }, include: { unsur: true }, orderBy: { nomor: "desc" } });
  cek(t.persetujuan === "MENUNGGU" && t.unsur[0]?.unsurId === unsur[1].id && t.pjId === (await db.pengguna.findUnique({ where: { nrp: "penyidik" } })).id, "tindakan tersimpan: menunggu persetujuan, unsur & PJ");
  r = await k.penyidik.req(rtls);
  cek(r.html.includes("RTLS belum aktif sebelum disetujui atasan") && !r.html.includes("Menunggu persetujuan Anda"), "penyidik: belum aktif, tanpa panel persetujuan");

  r = await k.kanit.req("/beranda");
  const notif = await db.notifikasi.findFirst({ where: { pengguna: { nrp: "kanit" }, jenis: "RTLS_PERSETUJUAN", tautan: rtls } });
  cek(notif && /Notifikasi<span[^>]*>\d+/.test(r.mentah.replace(/<!-- -->/g, "")), "kanit: notifikasi persetujuan + lencana jumlah di header");
  r = await k.kanit.req("/notifikasi");
  cek(r.status === 200 && r.html.includes("RTLS menunggu persetujuan") && !r.html.includes("Wahyu") && !r.html.includes("Hana"), "halaman notifikasi tanpa nama pihak");
  r = await k.penyidik.req(`/notifikasi/${notif.id}`);
  cek(r.status === 307 && r.lokasi.endsWith("/notifikasi") && !(await db.notifikasi.findUnique({ where: { id: notif.id } })).dibaca, "notifikasi milik orang lain tidak bisa dibuka");
  r = await k.kanit.req(`/notifikasi/${notif.id}`);
  cek(r.status === 307 && r.lokasi.endsWith(rtls) && (await db.notifikasi.findUnique({ where: { id: notif.id } })).dibaca, "buka notifikasi → ditandai dibaca & diarahkan ke RTLS");

  r = await k.kanit.kirim(rtls, 'name="keputusan"', { keputusan: "setuju" });
  // Panel persetujuan hilang setelah diputuskan → periksa hasilnya di database & halaman
cek(r.status === 200 && !galat(r.html) && (await db.tindakanRtls.findUnique({ where: { id: t.id } })).persetujuan === "DISETUJUI" && !r.html.includes("Menunggu persetujuan Anda"), "kanit menyetujui via formulir (R-02)");

  const formTindakan = (marker) => (f) => f.includes(`value="${t.id}"`) && f.includes(marker);
  r = await k.penyidik.kirim(rtls, formTindakan('name="status"'), { status: "SELESAI" });
  cek(/dokumen bukti/.test(galat(r.html) || ""), "selesai tanpa bukti ditolak (R-03)");
  r = await k.penyidik.kirim(rtls, formTindakan("Tautkan bukti"), { dokumenId: ahli.id });
  cek(/Bukti ditautkan/.test(ok(r) || ""), "tautkan dokumen bukti");
  r = await k.penyidik.kirim(rtls, formTindakan('name="status"'), { status: "SELESAI" });
  cek(!galat(r.html) && (await db.tindakanRtls.findUnique({ where: { id: t.id } })).status === "SELESAI" && (await db.auditLog.count({ where: { aksi: "RTLS_STATUS", objekId: p.id } })) === 1, "selesai dengan bukti");

  const t2 = await db.tindakanRtls.create({ data: { perkaraId: p.id, nomor: t.nomor + 1, tindakan: "Minta data pelanggan ke platform", sumber: "LAINNYA", pjId: t.pjId, tenggat: new Date(hari(5) + "T00:00:00+07:00"), persetujuan: "DISETUJUI", dibuatOlehId: t.pjId } });
  r = await k.kasubdit.kirim(rtls, (f) => f.includes(`value="${t2.id}"`) && f.includes('name="alasan"'), { tenggat: hari(9), alasan: "Platform meminta perpanjangan waktu" });
  const riwayat = await db.riwayatTenggatRtls.findMany({ where: { tindakanId: t2.id } });
  cek(/Tenggat diubah/.test(ok(r) || "") && riwayat.length === 1 && riwayat[0].alasan.startsWith("Platform"), "kasubdit mengubah tenggat beralasan (tercatat)");

  r = await k.wassidik.req(rtls);
  cek(r.status === 200 && !r.html.includes("Tambah tindakan") && !r.mentah.includes('name="status"'), "wassidik: RTLS hanya baca");
  r = await k.mindik.req(rtls);
  cek(r.status === 307, "mindik: RTLS ditolak");

  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
