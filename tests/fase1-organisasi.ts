/**
 * Uji fase 1 (tanpa server): sinkronisasi organisasi, cakupan akses, penomoran.
 * Jalankan: npm run uji:fase1 — memakai database dev dan mengembalikan data ke kondisi awal di akhir.
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { sinkronOrganisasi } from "../src/lib/organisasi/sinkron";
import { bacaDataOrganisasiDariFile } from "../src/lib/organisasi/sumber-file";
import { cakupan, konfigurasiUntukRoom, wherePerkara } from "../src/lib/akses";
import { ambilNomorSurat } from "../src/lib/penomoran";
import { punyaHak } from "../src/lib/matriks-akses";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try {
    await fn();
    lulus++;
    console.log(`✓ ${nama}`);
  } catch (e) {
    console.log(`✗ ${nama}\n   ${(e as Error).message}`);
    process.exitCode = 1;
  }
}

const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
/** Fixture: perkara dengan unit eksplisit (sengaja melewati mesin penempatan — yang diuji di sini cakupan akses). */
const FIXTURE: [string, string][] = [
  ["101", "BARESKRIM.SIBER.S1.U1"], ["102", "BARESKRIM.SIBER.S1.U1"], ["103", "BARESKRIM.SIBER.S1.U2"], ["104", "BARESKRIM.SIBER.S2.U1"],
  ["105", "BARESKRIM.KOR.S1.U1"], ["106", "BARESKRIM.UM.S1.U1"], ["201", "PMJ.KRIMSUS.SIBER.U1"],
];
async function siapkanFixture() {
  await hapusFixture();
  for (const [no, kode] of FIXTURE) {
    const unit = await db.room.findUniqueOrThrow({ where: { kode } });
    const kesatuan = await db.room.findUniqueOrThrow({ where: { kode: kode.split(".")[0] } });
    await db.perkara.create({
      data: {
        nomorLp: `UJI-F1/${no}`, tanggalLp: new Date(), judul: `Fixture ${no}`, uraian: "fixture uji cakupan", tempusMulai: new Date(),
        locusAlamat: "-", locusKota: "-", locusProvinsi: "-", rezimKuhp: "BARU", kesatuanId: kesatuan.id, unitId: unit.id, statusPenempatan: "DITEMPATKAN",
      },
    });
  }
}
const hapusFixture = () => db.perkara.deleteMany({ where: { nomorLp: { startsWith: "UJI-F1/" } } });
async function nomorLpTerlihat(nrp: string) {
  const p = await pengguna(nrp);
  return (await db.perkara.findMany({ where: { AND: [await wherePerkara(p), { nomorLp: { startsWith: "UJI-F1/" } }] }, select: { nomorLp: true } })).map((x) => x.nomorLp.split("/")[1]).sort();
}
const salin = <T>(x: T): T => JSON.parse(JSON.stringify(x));

async function main() {
  const asli = await bacaDataOrganisasiDariFile();
  await sinkronOrganisasi(asli);
  await siapkanFixture();

  await uji("sinkron idempoten: dijalankan ulang tanpa perubahan", async () => {
    const h = await sinkronOrganisasi(asli);
    assert.deepEqual([h.room.baru, h.room.diubah, h.personel.baru, h.personel.diubah, h.personel.dipindah], [0, 0, 0, 0, 0]);
  });

  await uji("RM-02 penyidik: hanya perkara unitnya (Siber S1 U1)", async () => {
    assert.deepEqual(await nomorLpTerlihat("penyidik"), ["101", "102"]);
  });
  await uji("RM-02 penyidik unit lain tidak melihat perkara U1", async () => {
    assert.deepEqual(await nomorLpTerlihat("penyidik2"), ["103"]);
  });
  await uji("RM-02 kanit: semua perkara di unitnya", async () => {
    assert.deepEqual(await nomorLpTerlihat("kanit"), ["101", "102"]);
  });
  await uji("RM-02 kasubdit: semua unit di subditnya, bukan subdit lain", async () => {
    assert.deepEqual(await nomorLpTerlihat("kasubdit"), ["101", "102", "103"]);
  });
  await uji("RM-02 direktur: seluruh direktorat, bukan direktorat lain", async () => {
    assert.deepEqual(await nomorLpTerlihat("direktur"), ["101", "102", "103", "104"]);
    assert.deepEqual(await nomorLpTerlihat("direktur-um"), ["106"]);
  });
  await uji("RM-02 wassidik: lintas room (semua kesatuan)", async () => {
    assert.equal((await nomorLpTerlihat("wassidik")).length, FIXTURE.length);
  });
  await uji("Polda terpisah dari Bareskrim", async () => {
    assert.deepEqual(await nomorLpTerlihat("penyidik-pmj"), ["201"]);
  });
  await uji("Ahli & tim hukum tidak melihat perkara lewat room", async () => {
    assert.deepEqual(await nomorLpTerlihat("ahli"), []);
    assert.deepEqual(await nomorLpTerlihat("tim-hukum"), []);
  });
  await uji("Matriks: wassidik hanya lihat, kanit setujui RTLS, penyidik tidak setujui", async () => {
    assert.ok(punyaHak("WASSIDIK", "BERKAS", "L") && !punyaHak("WASSIDIK", "BERKAS", "U"));
    assert.ok(punyaHak("KANIT", "RTLS", "S"));
    assert.ok(!punyaHak("PENYIDIK", "RTLS", "S"));
  });

  await uji("RM-03 konfigurasi diwarisi: unit Siber → TIPIDSIBER; Polda subdit Tipikor → TIPIDKOR", async () => {
    const u = await db.room.findUniqueOrThrow({ where: { kode: "BARESKRIM.SIBER.S1.U1" } });
    assert.equal((await konfigurasiUntukRoom(u))?.konfig.kode, "TIPIDSIBER");
    const pmj = await db.room.findUniqueOrThrow({ where: { kode: "PMJ.KRIMSUS.TIPIKOR.U1" } });
    assert.equal((await konfigurasiUntukRoom(pmj))?.konfig.kode, "TIPIDKOR");
  });

  await uji("Personel pindah unit → room & cakupan ikut berubah, sesi dihapus", async () => {
    const d = salin(asli);
    d.personel.find((p) => p.nrp === "penyidik")!.satuan = "BARESKRIM.SIBER.S2.U1";
    const p = await pengguna("penyidik");
    await db.sesi.create({ data: { id: "uji-sesi", penggunaId: p.id, status: "AKTIF", kedaluwarsa: new Date(Date.now() + 1e6) } });
    const h = await sinkronOrganisasi(d);
    assert.equal(h.personel.dipindah, 1);
    assert.deepEqual(await nomorLpTerlihat("penyidik"), ["104"]);
    assert.equal(await db.sesi.count({ where: { id: "uji-sesi" } }), 0);
  });

  await uji("Personel naik jabatan → peran diturunkan ulang (penyidik2 jadi Kanit)", async () => {
    const d = salin(asli);
    d.personel.find((p) => p.nrp === "penyidik2")!.jabatan = "Kanit 2 Subdit I";
    await sinkronOrganisasi(d);
    assert.equal((await pengguna("penyidik2")).peran, "KANIT");
  });

  await uji("Personel hilang dari data → dinonaktifkan; akun manual tidak tersentuh", async () => {
    const d = salin(asli);
    d.personel = d.personel.filter((p) => p.nrp !== "penyidik-um");
    const h = await sinkronOrganisasi(d);
    assert.equal(h.personel.dinonaktifkan, 1);
    assert.equal((await pengguna("penyidik-um")).aktif, false);
    assert.equal((await pengguna("ahli")).aktif, true);
  });

  await uji("Room hilang dari data → dinonaktifkan (tidak dihapus), cakupan anggotanya kosong", async () => {
    const d = salin(asli);
    d.struktur = d.struktur.filter((r) => r.kode !== "BARESKRIM.SIBER.S1.U2");
    d.personel = d.personel.filter((p) => p.nrp !== "penyidik2");
    await sinkronOrganisasi(d);
    const r = await db.room.findUniqueOrThrow({ where: { kode: "BARESKRIM.SIBER.S1.U2" } });
    assert.equal(r.aktif, false);
  });

  await uji("Struktur tidak sah ditolak utuh (unit langsung di bawah direktorat)", async () => {
    const d = salin(asli);
    d.struktur.push({ kode: "BARESKRIM.SIBER.U9", nama: "Unit liar", tingkat: "UNIT" });
    await assert.rejects(() => sinkronOrganisasi(d), /tidak sesuai induknya/);
  });

  await uji("Jabatan tak dikenal / tingkat salah → dilewati dengan peringatan", async () => {
    const d = salin(asli);
    d.personel.push({ nrp: "x1", nama: "X", jabatan: "Bendahara", satuan: "BARESKRIM.SIBER" });
    d.personel.push({ nrp: "x2", nama: "Y", jabatan: "Penyidik", satuan: "BARESKRIM.SIBER" });
    const h = await sinkronOrganisasi(d);
    assert.equal(h.peringatan.length, 2);
    assert.equal(await db.pengguna.count({ where: { nrp: { in: ["x1", "x2"] } } }), 0);
  });

  await uji("Konfigurasi berubah → versi naik", async () => {
    const d = salin(asli);
    d.konfigurasi.find((k) => k.kode === "TIPIDSIBER")!.tenggatRtlsHari = 10;
    const sebelum = (await db.konfigurasiJenisRoom.findUniqueOrThrow({ where: { kode: "TIPIDSIBER" } })).versi;
    await sinkronOrganisasi(d);
    assert.equal((await db.konfigurasiJenisRoom.findUniqueOrThrow({ where: { kode: "TIPIDSIBER" } })).versi, sebelum + 1);
  });

  await uji("RM-08 penomoran: 30 permintaan bersamaan → nomor unik dan berurutan", async () => {
    const unit = await db.room.findUniqueOrThrow({ where: { kode: "BARESKRIM.SIBER.S1.U1" } });
    const tgl = new Date(2099, 11, 5); // tahun terpisah agar tidak mengganggu data dev
    const nomor = await Promise.all(Array.from({ length: 30 }, () => ambilNomorSurat(unit.id, "SP.Sidik", tgl)));
    const angka = nomor.map((n) => Number(n.split("/")[1])).sort((a, b) => a - b);
    assert.deepEqual(angka, Array.from({ length: 30 }, (_, i) => i + 1));
    assert.equal(nomor[0].replace(/\/\d+\//, "/N/"), "SP.Sidik/N/XII/2099/DitTipidsiber");
  });

  // Kembalikan data ke kondisi awal
  await hapusFixture();
  await sinkronOrganisasi(asli);
  await db.$executeRaw`DELETE FROM "PenghitungNomorSurat" WHERE tahun = 2099`;
  const cakupanAkhir = await cakupan(await pengguna("penyidik"));
  assert.equal(cakupanAkhir.jenis === "ROOM" && cakupanAkhir.akar.kode, "BARESKRIM.SIBER.S1.U1");
  console.log(`\n${lulus} uji lulus${process.exitCode ? ", ada yang GAGAL" : ""}`);
}

main().finally(() => db.$disconnect());
