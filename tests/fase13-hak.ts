/**
 * Uji fase 13: hak para pihak HK-01–HK-08 dan US-08 (laporan pemeriksaan tanpa advokat/rekaman per room & periode).
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { namaTampil } from "../src/lib/perkara/tampil";
import { periksaKelengkapan } from "../src/lib/berkas/kelengkapan";
import {
  aturDiversi, aturPerlindungan, aturPihak, catatAdvokat, catatHak, catatPemberitahuanKeluarga, catatPendamping, catatRekaman, daftarHak, evaluasiDiversi,
  jadwalkanSesi, kepatuhanDiversi, kepatuhanKeluarga, kepatuhanSesi, laporanKepatuhan, selesaikanSesi,
} from "../src/lib/hak/layanan";
import { isoTanggal } from "../src/lib/rtls/layanan";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try {
    await fn();
    lulus++;
    console.log(`✓ ${nama}`);
  } catch (e) {
    console.log(`✗ ${nama}\n   ${(e as Error).stack?.split("\n").slice(0, 4).join("\n   ")}`);
    process.exitCode = 1;
  }
}
const tolak = async (fn: () => Promise<unknown>, pola: RegExp) => assert.rejects(fn, (e: Error) => { assert.match(e.message, pola); return true; });
const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
const lokal = (d: Date) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");
const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(200, 7)]);

async function main() {
  const [penyidik, penyidik2, kanit, kasubdit, wassidik, penyidikUm] = await Promise.all(["penyidik", "penyidik2", "kanit", "kasubdit", "wassidik", "penyidik-um"].map(pengguna));
  const p103 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/103/" } } });
  const id = p103.id;
  const buat = (data: object) => db.pihak.create({ data: { perkaraId: id, urutan: 50, ...data } as never });
  const ts = await buat({ peran: "TERSANGKA", nama: "John Carter", tanggalLahir: new Date("1985-03-03"), bahasaDipakai: "Inggris" });
  const saksi = await buat({ peran: "SAKSI", nama: "Siti Aminah", tanggalLahir: new Date("1990-01-01"), disabilitas: true });
  const anak = await buat({ peran: "TERSANGKA", nama: "Rizky Ananda", tanggalLahir: new Date("2011-05-05") });
  const korban = await buat({ peran: "KORBAN", nama: "Maria Ulfa", tanggalLahir: new Date("1995-01-01") });
  const dok = async (jenisKode: string, pihakId: string | null, judul: string) =>
    (await unggahDokumen(penyidik, id, { jenisKode, judul, tanggalDokumen: isoTanggal(new Date()), pihakId: pihakId ?? "" }, { nama: "d.txt", isi: Buffer.from(judul) })).dokumenId;
  const hakTs = await dok("PEMBERITAHUAN_HAK", ts.id, "BA pemberitahuan hak John");
  const bapTs = await dok("BAP_TERSANGKA", ts.id, "BAP Tersangka John");
  const kodeTs = daftarHak("TERSANGKA").map((h) => h.kode);
  let s1 = "";

  await uji("HK-01 daftar hak per peran & aturan kepatuhan (murni)", async () => {
    assert.ok(kodeTs.includes("ADVOKAT") && kodeTs.includes("KELUARGA"));
    assert.ok(daftarHak("KORBAN").some((h) => h.kode === "RESTITUSI"));
    const dasar = { status: "SELESAI" as const, jadwal: new Date(), hakDiberitahukan: kodeTs, hakDokumenId: "x", advokatNama: "A", advokatHadir: true, penolakanDokumenId: null, rekamanSha256: "h", pendamping: [] };
    const orang = { peran: "TERSANGKA" as const, tanggalLahir: new Date("1980-01-01"), disabilitas: false, jenis: "ORANG" as const, bahasaDipakai: null };
    assert.deepEqual(kepatuhanSesi(dasar, orang), []);
    assert.deepEqual(kepatuhanSesi({ ...dasar, advokatHadir: false }, orang).map((t) => t.kode), ["ADVOKAT"]);
    assert.deepEqual(kepatuhanSesi({ ...dasar, advokatHadir: false, penolakanDokumenId: "surat" }, orang), [], "menolak didampingi dengan surat pernyataan");
    assert.deepEqual(kepatuhanSesi({ ...dasar, rekamanSha256: null }, orang).map((t) => [t.kode, t.warna]), [["REKAMAN", "merah"]]);
    assert.deepEqual(kepatuhanSesi({ ...dasar, hakDiberitahukan: daftarHak("SAKSI").map((h) => h.kode), rekamanSha256: null }, { ...orang, peran: "SAKSI" as const }).map((t) => t.warna), ["kuning"], "saksi dewasa tanpa rekaman: kuning");
  });

  await uji("HK-02/HK-04: jadwal tersangka tanpa advokat & berbahasa asing → peringatan ke atasan", async () => {
    await tolak(() => jadwalkanSesi(penyidik2, id, { pihakId: ts.id, jadwal: lokal(new Date()), lokasi: "Ruang periksa Siber" }), /tidak berwenang/);
    const r = await jadwalkanSesi(penyidik, id, { pihakId: ts.id, jadwal: lokal(new Date()), lokasi: "Ruang periksa Siber" });
    s1 = r.sesi.id;
    assert.ok(r.peringatan.some((x) => /tanpa advokat/.test(x)));
    assert.ok(r.peringatan.some((x) => /juru bahasa/.test(x)));
    assert.ok(await db.notifikasi.count({ where: { penggunaId: kanit.id, jenis: "HAK_PERINGATAN" } }));
  });

  await uji("HK-01: pemeriksaan tidak bisa diselesaikan sebelum pemberitahuan hak bertanda tangan; selesai dengan temuan dicatat", async () => {
    await tolak(() => selesaikanSesi(penyidik, s1, bapTs), /pemberitahuan hak/);
    await tolak(() => catatHak(penyidik, s1, ["TIDAK_ADA"], hakTs), /tidak dikenal/);
    await tolak(() => catatHak(penyidik, s1, kodeTs, ""), /berita acara pemberitahuan hak/);
    await catatHak(penyidik, s1, kodeTs, hakTs);
    await tolak(() => selesaikanSesi(penyidik, s1, hakTs), /BAP_TERSANGKA/);
    const t = await selesaikanSesi(penyidik, s1, bapTs);
    assert.deepEqual(t.map((x) => x.kode).sort(), ["ADVOKAT", "JURU_BAHASA", "REKAMAN"]);
    assert.ok(await db.notifikasi.count({ where: { penggunaId: wassidik.id, jenis: "HAK_PELANGGARAN" } }), "temuan merah dilaporkan ke Wassidik");
  });

  await uji("HK-02/03/04: pemeriksaan lengkap — advokat hadir, juru bahasa, rekaman tersimpan dengan hash → tanpa temuan", async () => {
    const r = await jadwalkanSesi(penyidik, id, { pihakId: ts.id, jadwal: lokal(new Date()), lokasi: "Ruang periksa Siber", advokatNama: "Andi Saputra, S.H.", advokatNomor: "PERADI 12.345" });
    const sid = r.sesi.id;
    await tolak(() => catatAdvokat(penyidik, sid, { nama: "Andi", hadir: true }), /nomor induk/);
    await catatAdvokat(penyidik, sid, { nama: "Andi Saputra, S.H.", nomor: "PERADI 12.345", hadir: true });
    await tolak(() => catatPendamping(penyidik, sid, [{ jenis: "DUKUN", nama: "X" }]), /tidak dikenal/);
    await catatPendamping(penyidik, sid, [{ jenis: "JURU_BAHASA", nama: "Rina Translator", instansi: "HPI" }]);
    await tolak(() => catatRekaman(penyidik, sid, { berkas: { nama: "x.mp4", isi: Buffer.from("bukan video") } }), /bukan rekaman/);
    await tolak(() => catatRekaman(penyidik, sid, { sha256: "abc", lokasi: "NAS" }), /SHA-256/);
    await catatRekaman(penyidik, sid, { berkas: { nama: "periksa.mp4", isi: mp4() } });
    await tolak(() => catatRekaman(penyidik, sid, { berkas: { nama: "periksa.mp4", isi: mp4() } }), /sudah tercatat/);
    const s = await db.sesiPemeriksaan.findUniqueOrThrow({ where: { id: sid } });
    assert.equal(s.rekamanMime, "video/mp4");
    await catatHak(penyidik, sid, kodeTs, hakTs);
    assert.deepEqual(await selesaikanSesi(penyidik, sid, bapTs), []);
  });

  await uji("HK-04: saksi disabilitas tanpa pendamping → temuan; rekaman besar dicatat via hash + lokasi", async () => {
    const r = await jadwalkanSesi(penyidik, id, { pihakId: saksi.id, jadwal: lokal(new Date()), lokasi: "Rumah saksi" });
    assert.ok(r.peringatan.some((x) => /disabilitas/.test(x)));
    await catatRekaman(penyidik, r.sesi.id, { sha256: "a".repeat(64), lokasi: "NAS Subdit I / 2026 / periksa-siti.mp4" });
    await catatHak(penyidik, r.sesi.id, daftarHak("SAKSI").map((h) => h.kode), await dok("PEMBERITAHUAN_HAK", saksi.id, "BA hak Siti"));
    const t = await selesaikanSesi(penyidik, r.sesi.id, await dok("BAP_SAKSI", saksi.id, "BAP Saksi Siti"));
    assert.deepEqual(t.map((x) => x.kode), ["DISABILITAS"]);
  });

  await uji("HK-06: penanda rentan manual → identitas disamarkan; bahasa Indonesia tidak memicu juru bahasa", async () => {
    assert.equal(namaTampil(korban, p103.tempusMulai), "Maria Ulfa");
    await aturPihak(penyidik, korban.id, { rentanManual: true, bahasaDipakai: "Bahasa Indonesia" });
    const k = await db.pihak.findUniqueOrThrow({ where: { id: korban.id } });
    assert.equal(namaTampil(k, p103.tempusMulai), "M.U. (disamarkan)");
    assert.equal(k.bahasaDipakai, null);
  });

  await uji("HK-07: rujukan LPSK & restitusi hanya untuk korban", async () => {
    await tolak(() => aturPerlindungan(penyidik, ts.id, { statusLpsk: "DIAJUKAN" }), /korban, saksi/);
    await tolak(() => aturPerlindungan(penyidik, saksi.id, { restitusiDiajukan: true }), /hanya untuk korban/);
    await aturPerlindungan(penyidik, korban.id, { statusLpsk: "DIAJUKAN", rujukLpskPada: isoTanggal(new Date()), nomorSuratLpsk: "B/LPSK/1", restitusiDiajukan: true, nilaiRestitusi: "15.000.000" });
    const l = await db.perlindunganKorban.findUniqueOrThrow({ where: { pihakId: korban.id } });
    assert.equal(l.nilaiRestitusi, BigInt(15000000));
  });

  await uji("HK-05: pemberitahuan keluarga ≤ 24 jam; tercatat per tahanan", async () => {
    const awal = new Date("2026-12-01T10:00:00+07:00");
    assert.equal(kepatuhanKeluarga({ tahap: [{ mulai: awal }], pemberitahuan: [] }, new Date("2026-12-02T12:00:00+07:00"))!.warna, "merah");
    assert.equal(kepatuhanKeluarga({ tahap: [{ mulai: awal }], pemberitahuan: [{ waktu: new Date("2026-12-01T12:00:00+07:00") }] }), null);
    assert.match(kepatuhanKeluarga({ tahap: [{ mulai: awal }], pemberitahuan: [{ waktu: new Date("2026-12-03T12:00:00+07:00") }] })!.teks, /terlambat/);
    const t = await db.tahanan.findFirstOrThrow({ where: { perkara: { nomorLp: { contains: "/101/" } } } });
    await tolak(() => catatPemberitahuanKeluarga(penyidik, t.id, { waktu: lokal(new Date()), cara: "MERPATI", penerima: "Ibu", hubungan: "Ibu kandung" }), /tidak dikenal/);
    await catatPemberitahuanKeluarga(penyidik, t.id, { waktu: lokal(new Date()), cara: "TELEPON", penerima: "Ibu tersangka", hubungan: "Ibu kandung" });
    assert.equal(await db.pemberitahuanKeluarga.count({ where: { tahananId: t.id } }), 1);
  });

  await uji("HK-08: anak tersangka — diversi wajib (ancaman < 7 tahun), Bapas & orang tua wajib di pemeriksaan", async () => {
    const ev = await evaluasiDiversi(anak.id);
    assert.ok(ev.anak && ev.wajibMenurutAncaman, `ancaman ${ev.maksBulan} bulan`);
    assert.equal(kepatuhanDiversi(null, p103.dibuatPada)!.warna, "merah");
    let k = await periksaKelengkapan(id);
    assert.ok(k.butir.some((b) => b.warna === "merah" && /diversi/i.test(b.teks)));
    await tolak(() => aturDiversi(penyidik, anak.id, { hasil: "BERHASIL" }), /berita acara/);
    await aturDiversi(penyidik, anak.id, { dimulaiPada: isoTanggal(new Date()) });
    assert.equal((await db.diversi.findUniqueOrThrow({ where: { pihakId: anak.id } })).wajib, true);
    await tolak(() => aturDiversi(penyidik, ts.id, {}), /hanya untuk anak/);
    k = await periksaKelengkapan(id);
    assert.ok(!k.butir.some((b) => b.warna === "merah" && /diversi/i.test(b.teks)));
    const r = await jadwalkanSesi(penyidik, id, { pihakId: anak.id, jadwal: lokal(new Date()), lokasi: "Ruang ramah anak" });
    assert.ok(r.peringatan.some((x) => /Bapas dan orang tua/.test(x)));
  });

  await uji("US-08: laporan kepatuhan per room & periode — Wassidik semua, Kasubdit room sendiri, penyidik ditolak", async () => {
    const dari = new Date(Date.now() - 86_400_000), sampai = new Date(Date.now() + 86_400_000);
    const w = await laporanKepatuhan(wassidik, dari, sampai);
    const r = w.ringkasan.find((x) => /Unit 1/.test(x.room) && /Siber/i.test(x.room))!;
    assert.equal(r.pemeriksaan, 3);
    assert.equal(r.tanpaAdvokat, 1);
    assert.equal(r.tanpaRekaman, 1);
    assert.equal(r.pendampingKurang, 2);
    assert.ok(w.rincian.length >= 2);
    const ks = await laporanKepatuhan(kasubdit, dari, sampai);
    assert.equal(ks.ringkasan.reduce((n, x) => n + x.pemeriksaan, 0), 3);
    assert.equal((await laporanKepatuhan(await pengguna("direktur-um"), dari, sampai)).ringkasan.length, 0, "direktorat lain tidak melihat");
    await tolak(() => laporanKepatuhan(penyidik, dari, sampai), /Wassidik/);
    assert.equal((await laporanKepatuhan(wassidik, new Date("2020-01-01"), new Date("2020-02-01"))).ringkasan.length, 0, "periode lain kosong");
    void penyidikUm;
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
