/** Uji HTTP fase 2–3: basis data hukum (UI berversi) & perkara/penempatan/triase. */
const { PrismaClient } = require(process.env.WEB + "/node_modules/@prisma/client");
const { klien, pencatat, galat, BASE } = require("./_klien.cjs");
const db = new PrismaClient();
const { cek, selesai } = pencatat();
const pasalId = async (uu, nomor) => (await db.pasal.findUnique({ where: { uuKode_nomor: { uuKode: uu, nomor } } })).id;
const besok = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const kemarin = new Date(Date.now() - 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

(async () => {
  const k = {};
  for (const n of ["tim-hukum", "penyidik", "penyidik-um", "kasubdit-um", "wassidik", "mindik", "ahli", "penyidik-ppa"]) { k[n] = klien(); await k[n].login(n); }

  // ── Fase 2 ──
  const id492 = await pasalId("KUHP_BARU", "492");
  for (const path of ["/aturan", "/aturan/pasal", `/aturan/pasal/${id492}`, "/aturan/pemetaan", "/aturan/denda", "/aturan/penempatan", "/aturan/pasal/baru"]) {
    const r = await k["tim-hukum"].req(path);
    cek(r.status === 200, `tim hukum: ${path} → 200`);
  }
  let r = await k.penyidik.req("/aturan/pasal");
  cek(r.status === 200 && r.html.includes("Penipuan"), "penyidik: boleh lihat daftar pasal");
  cek(!r.html.includes("Tambah pasal"), "penyidik: tanpa tombol tambah pasal");
  r = await k.penyidik.req("/aturan/penempatan");
  cek(r.status === 307 && r.lokasi.includes("ditolak"), "penyidik: aturan penempatan ditolak (matriks: —)");
  r = await k.ahli.req("/aturan");
  cek(r.status === 307, "ahli: basis data hukum ditolak");
  r = await k["tim-hukum"].req("/aturan/penempatan");
  cek(r.html.includes("Versi 1") && r.html.includes("berlaku") && r.html.includes("pencemaran lingkungan") && !/\|pencemaran(\||")/.test(r.html), "aturan penempatan berlaku memuat koreksi kata kunci 'pencemaran lingkungan'");

  r = await k["tim-hukum"].kirim(`/aturan/pasal/${id492}`, 'name="pasalId"');
  cek(r.status === 303 && r.lokasi.includes("versi="), "tim hukum: buat draf versi baru pasal 492");
  const halDraf = r.lokasi.replace(BASE, "");
  r = await k["tim-hukum"].kirim(halDraf, "Simpan draf", { penjaraMaksBulan: "60", catatanAncaman: "UJI-HTTP" });
  cek(r.html.includes("Draf tersimpan"), "tim hukum: simpan draf");
  r = await k["tim-hukum"].kirim(halDraf, "Terbitkan versi", { berlakuMulai: kemarin });
  cek(/masa lalu/.test(galat(r.html) || ""), "terbit berlaku surut ditolak");
  r = await k["tim-hukum"].kirim(halDraf, "Terbitkan versi", { berlakuMulai: besok });
  cek(/diterbitkan/.test(r.html), "terbit dengan tanggal besok");
  r = await k.penyidik.req("/aturan/pasal?q=492");
  cek(r.html.includes("terjadwal"), "versi baru tampil terjadwal; versi berlaku tetap");
  const v = await db.pasalVersi.findFirst({ where: { pasalId: id492, catatanAncaman: "UJI-HTTP" } });
  cek(v && v.status === "TERBIT", "versi baru tersimpan TERBIT dan tidak bisa diubah lagi");

  // ── Fase 3 ──
  r = await k.mindik.req("/perkara/baru");
  cek(r.status === 307, "mindik: tidak bisa membuat perkara");
  r = await k["penyidik-um"].req("/perkara/baru");
  cek(r.status === 200 && !/name="room|Pilih room/i.test(r.html), "US-09: formulir perkara tanpa pilihan room");
  const payload = (over) => JSON.stringify({
    nomorLp: `UJI-HTTP/${Math.random().toString(36).slice(2, 8)}`, tanggalLp: "2026-12-01", judul: "Uji HTTP", uraian: "Uraian kejadian uji HTTP untuk penempatan otomatis room perkara.",
    tempusMulai: "2026-11-15T10:00", tempusSelesai: "", tempusPerkiraan: false, locusAlamat: "Jl. Uji 1", locusKota: "Jakarta", locusProvinsi: "DKI Jakarta",
    nilaiKerugian: "", buktiElektronikUtama: false, indikasiAliranDana: false, pihak: [{ kunci: "a", peran: "PELAPOR", jenis: "ORANG", nama: "Pelapor HTTP", nik: "", tanggalLahir: "", alamat: "", pekerjaan: "", penyelenggaraNegara: false, korbanKekerasanSeksual: false, disabilitas: false, nomorIndukBerusaha: "", bentukBadan: "", pengurusDariKunci: "" }],
    ...over,
  });
  r = await k["penyidik-um"].kirim("/perkara/baru", 'name="payload"', { payload: payload({ pasal: [{ pasalId: await pasalId("UU_ITE", "30 jo. 46") }], buktiElektronikUtama: true }) });
  cek(/ditempatkan otomatis di[^<]*Dit Tipidsiber/.test(r.html) && r.html.includes("di luar cakupan room Anda"), "penyidik Tipidum → perkara siber otomatis ke Dit Tipidsiber + alasan");
  r = await k["penyidik-um"].kirim("/perkara/baru", 'name="payload"', { payload: payload({ pasal: [] }) });
  cek(/minimal satu pasal/.test(r.html), "validasi: minimal satu pasal");
  r = await k["penyidik-um"].kirim("/perkara/baru", 'name="payload"', { payload: payload({ tempusMulai: "2025-10-01T10:00", pasal: [{ pasalId: await pasalId("KUHP_BARU", "476"), diterapkan: "BARU" }] }) });
  cek(/alasan pemilihan pasal/.test(r.html), "B-02 lewat formulir: alasan peralihan wajib");
  r = await k["penyidik-um"].kirim("/perkara/baru", 'name="payload"', { payload: payload({ uraian: "Korban tertipu jual beli lewat aplikasi marketplace; penjual menghilang.", pasal: [{ pasalId: id492 }], buktiElektronikUtama: true }) });
  cek(/antrean triase/.test(r.html), "sinyal bertentangan → antrean triase");
  const triase = await db.perkara.findFirst({ where: { nomorLp: { startsWith: "UJI-HTTP/" }, statusPenempatan: "TRIASE" } });

  r = await k["kasubdit-um"].req("/triase");
  cek(r.status === 200 && r.html.includes(triase.nomorLp) && r.html.includes("Tetapkan room"), "kasubdit-um: perkara triase tampil dengan formulir");
  r = await k["penyidik-um"].req("/triase");
  cek(r.status === 307, "penyidik: halaman triase ditolak");
  const um = await db.room.findUnique({ where: { kode: "BARESKRIM.UM" } });
  const siber = await db.room.findUnique({ where: { kode: "BARESKRIM.SIBER" } });
  r = await k["kasubdit-um"].kirim("/triase", triase.id, { roomId: siber.id });
  cek(/tidak berwenang/.test(galat(r.html) || ""), "kasubdit-um tidak bisa memilih room di luar wewenang (Siber)");
  r = await k["kasubdit-um"].kirim("/triase", triase.id, { roomId: um.id, catatan: "Penipuan konvensional" });
  cek(/ditempatkan di[^<]*Tipidum/.test(r.html), "kasubdit-um mengonfirmasi → Tipidum");
  r = await k["penyidik-um"].req(`/perkara/${triase.id}`);
  cek(r.html.includes("triase dikonfirmasi") && r.html.includes("Penipuan konvensional"), "riwayat penempatan mencatat keputusan & catatan");

  const p106 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/106/" } } });
  r = await k["penyidik-um"].req(`/perkara/${p106.id}`);
  cek(r.html.includes("rezim peralihan") && r.html.includes("Pasal 363") && r.html.includes("Alasan:"), "detail perkara peralihan: pasal lama & baru + alasan");
  r = await k["penyidik-um"].req(`/perkara/${p106.id}/ubah`);
  cek(r.status === 200 && r.html.includes("Simpan perubahan"), "penyidik unit pemilik: halaman ubah");
  cek((await db.auditLog.count({ where: { aksi: "LIHAT_DATA_PRIBADI", objekId: p106.id } })) >= 1, "membuka NIK di formulir ubah tercatat (LIHAT_DATA_PRIBADI)");
  r = await k.penyidik.req(`/perkara/${p106.id}/ubah`);
  cek(r.status === 404, "penyidik unit lain: halaman ubah 404");

  const p108 = await db.perkara.findFirst({ where: { nomorLp: { contains: "/108/" } } });
  r = await k["penyidik-ppa"].req(`/perkara/${p108.id}`);
  cek(r.status === 200 && r.html.includes("(disamarkan)") && !r.html.includes("Anak Korban"), "korban anak disamarkan di detail");
  r = await k.wassidik.req("/perkara");
  cek(r.html.includes("triase") , "wassidik: melihat semua termasuk triase");
  r = await k.mindik.req("/perkara");
  cek(!r.html.includes(">triase<"), "mindik: perkara triase tidak tampil");

  await db.perkara.deleteMany({ where: { nomorLp: { startsWith: "UJI-HTTP/" } } });
  await db.pasalVersi.deleteMany({ where: { catatanAncaman: "UJI-HTTP" } });
  selesai();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
