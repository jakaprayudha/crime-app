/**
 * Uji fase 2 (basis data hukum) & fase 3 (perkara, pihak, penempatan otomatis, triase, pelimpahan).
 * Jalankan: npm run uji:fase23 — memakai database dev; semua data uji (prefix UJI-F23/) dibersihkan di akhir.
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { muatDataHukum } from "../src/lib/hukum/muat";
import { kategoriDendaBerlaku, setAturanBerlaku, versiPasalBerlaku } from "../src/lib/hukum/versi";
import { lebihRingan, pidanaAlternatif, teksAncaman } from "../src/lib/hukum/ancaman";
import { hitungSkor, type AturanRingkas, type DataAnalisis } from "../src/lib/penempatan/skor";
import { bolehPutuskanTriase, konfirmasiTriase, putuskanPelimpahan } from "../src/lib/penempatan/tempatkan";
import { buatPerkara, ubahPerkara } from "../src/lib/perkara/simpan";
import { wherePerkara } from "../src/lib/akses";
import { hashNik } from "../src/lib/nik";
import { namaTampil } from "../src/lib/perkara/tampil";
import { cariPasal } from "../src/lib/perkara/pasal-dto";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try {
    await fn();
    lulus++;
    console.log(`✓ ${nama}`);
  } catch (e) {
    console.log(`✗ ${nama}\n   ${(e as Error).stack?.split("\n").slice(0, 3).join("\n   ")}`);
    process.exitCode = 1;
  }
}

const PREFIX = "UJI-F23/";
const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
const pasalId = async (uu: string, nomor: string) => (await db.pasal.findUniqueOrThrow({ where: { uuKode_nomor: { uuKode: uu, nomor } } })).id;
let urut = 0;
function input(over: Record<string, unknown> = {}) {
  return {
    nomorLp: `${PREFIX}${++urut}`, tanggalLp: "2026-12-01", judul: "Perkara uji otomatis", uraian: "Uraian kejadian untuk pengujian otomatis sistem berkas perkara.",
    tempusMulai: "2026-11-01T10:00", locusAlamat: "Jl. Uji No. 1", locusKota: "Jakarta", locusProvinsi: "DKI Jakarta",
    pihak: [{ kunci: "a", peran: "PELAPOR", jenis: "ORANG", nama: "Pelapor Uji" }], ...over,
  };
}
async function terlihat(nrp: string, perkaraId: string) {
  return !!(await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(await pengguna(nrp))] } }));
}
const tolak = async (fn: () => Promise<unknown>, pola: RegExp) => assert.rejects(fn, (e: Error) => { assert.match(e.message, pola); return true; });

async function bersihkan() {
  await db.perkara.deleteMany({ where: { nomorLp: { startsWith: PREFIX } } });
  await db.pasalVersi.deleteMany({ where: { catatan: "UJI-F23" } });
  await db.setAturanPenempatan.deleteMany({ where: { catatan: "UJI-F23" } });
}

async function main() {
  await bersihkan();

  // ───────────── Fase 2: basis data hukum ─────────────
  await uji("Pemuat data awal idempoten (tidak menimpa data yang dikelola lewat UI)", async () => {
    const h = await muatDataHukum();
    assert.deepEqual(h, { uu: 0, pasal: 0, pemetaan: 0, denda: 0, aturan: 0 });
  });

  await uji("Versi pasal: versi terbit dengan tanggal mendatang belum dipakai; draf tidak pernah dipakai", async () => {
    const id = await pasalId("KUHP_BARU", "476");
    const v1 = await versiPasalBerlaku(id);
    const dasar = { pasalId: id, judul: "Pencurian (uji)", rumusan: "uji", penjaraMaksBulan: 72, catatan: "UJI-F23" };
    await db.pasalVersi.create({ data: { ...dasar, versi: 90, status: "TERBIT", berlakuMulai: new Date("2030-01-01T00:00:00+07:00") } });
    await db.pasalVersi.create({ data: { ...dasar, versi: 91, status: "DRAF", berlakuMulai: new Date("2026-01-01T00:00:00+07:00") } });
    assert.equal((await versiPasalBerlaku(id))?.id, v1?.id);
    assert.equal((await versiPasalBerlaku(id, new Date("2030-06-01")))?.versi, 90);
  });

  await uji("Ancaman: denda kategori tampil dengan nominal versi berlaku", async () => {
    const v = (await versiPasalBerlaku(await pasalId("KUHP_BARU", "476")))!;
    const denda = await kategoriDendaBerlaku();
    assert.equal(teksAncaman(v, denda?.nominal), "penjara paling lama 5 tahun atau denda paling banyak kategori V (Rp500.000.000)");
  });

  await uji("Jenis pidana baru: pengawasan (≤5 th) & kerja sosial (<5 th) hanya untuk KUHP baru", async () => {
    const v476 = (await versiPasalBerlaku(await pasalId("KUHP_BARU", "476")))!;
    const v492 = (await versiPasalBerlaku(await pasalId("KUHP_BARU", "492")))!;
    const v459 = (await versiPasalBerlaku(await pasalId("KUHP_BARU", "459")))!;
    assert.deepEqual(pidanaAlternatif(v476, "KUHP_BARU"), ["pidana pengawasan"]);
    assert.deepEqual(pidanaAlternatif(v492, "KUHP_BARU"), ["pidana pengawasan", "pidana kerja sosial"]);
    assert.deepEqual(pidanaAlternatif(v459, "KUHP_BARU"), []);
    assert.deepEqual(pidanaAlternatif(v492, "KUHP_LAMA"), []);
  });

  await uji("Perbandingan asas paling menguntungkan: 351 (2 th 8 bln) vs 466 (2 th 6 bln) → KUHP baru lebih ringan", async () => {
    const lama = (await versiPasalBerlaku(await pasalId("KUHP_LAMA", "351 ayat (1)"), new Date("2025-01-01")))!;
    const baru = (await versiPasalBerlaku(await pasalId("KUHP_BARU", "466 ayat (1)")))!;
    assert.equal(lebihRingan(lama, baru), "BARU");
  });

  await uji("Set aturan penempatan terbit dengan tanggal mendatang belum dipakai", async () => {
    const sekarang = await setAturanBerlaku();
    await db.setAturanPenempatan.create({ data: { versi: 990, status: "TERBIT", berlakuMulai: new Date("2030-01-01"), skorCukup: 1, ambangKeyakinan: 0, skorPendukungMin: 1, catatan: "UJI-F23" } });
    assert.equal((await setAturanBerlaku())?.id, sekarang?.id);
    assert.equal((await setAturanBerlaku(new Date("2030-02-01")))?.versi, 990);
  });

  await uji("Pencarian pasal (formulir): KUHP lama tidak muncul langsung; peralihan memunculkan pasangan + saran", async () => {
    const lama = await cariPasal("penipuan", new Date("2025-06-01"));
    const p492 = lama.find((x) => x.nomor === "492")!;
    assert.ok(p492 && lama.every((x) => x.uuKode !== "KUHP_LAMA"));
    assert.equal(p492.peralihan?.lama?.nomor, "378");
    assert.equal(p492.peralihan?.lebihRingan, "SAMA");
    const baru = await cariPasal("penipuan", new Date("2026-06-01"));
    assert.equal(baru.find((x) => x.nomor === "492")?.peralihan, null);
    const ite = await cariPasal("ITE", new Date("2026-06-01"));
    assert.ok(ite.length >= 4 && ite.every((x) => x.uuKode === "UU_ITE"));
    // UU TPKS (2022) tidak ditawarkan untuk tempus 2021, tetapi ditawarkan untuk tempus 2026
    assert.equal((await cariPasal("pelecehan", new Date("2021-01-01"))).filter((x) => x.uuKode === "UU_TPKS").length, 0);
    assert.equal((await cariPasal("pelecehan", new Date("2026-06-01"))).filter((x) => x.uuKode === "UU_TPKS").length, 1);
  });

  // ───────────── Fase 3: mesin penilaian (murni) ─────────────
  const set = (await setAturanBerlaku())!;
  const kosong: DataAnalisis = { teks: "", pasal: [], buktiElektronikUtama: false, indikasiAliranDana: false, nilaiKerugian: null, pihak: [] };

  await uji("Skor: pasal UU ITE + bukti elektronik → TIPIDSIBER, keyakinan 100%", async () => {
    const h = hitungSkor({ ...kosong, pasal: [{ uuKode: "UU_ITE", uuSingkatan: "UU ITE", nomor: "30 jo. 46" }], buktiElektronikUtama: true }, set.aturan, set);
    assert.equal(h.jenisUtama, "TIPIDSIBER");
    assert.equal(h.keyakinan, 1);
    assert.equal(h.perluTriase, false);
  });

  await uji("Skor: penipuan KUHP + modus aplikasi → sinyal bertentangan → triase", async () => {
    const h = hitungSkor({ ...kosong, teks: "transaksi lewat aplikasi", pasal: [{ uuKode: "KUHP_BARU", uuSingkatan: "KUHP baru", nomor: "492" }], buktiElektronikUtama: true }, set.aturan, set);
    assert.equal(h.perluTriase, true);
    assert.match(h.alasanTriase!, /bertentangan/);
    assert.deepEqual(h.kandidat, ["TIPIDSIBER", "TIPIDUM"]);
  });

  await uji("Skor: tanpa sinyal → triase dengan alasan jelas", async () => {
    const h = hitungSkor(kosong, set.aturan, set);
    assert.equal(h.jenisUtama, null);
    assert.match(h.alasanTriase!, /Tidak ada sinyal/);
  });

  await uji("Skor: aliran dana → TIPIDEKSUS sebagai room pendukung (RM-04)", async () => {
    const h = hitungSkor({ ...kosong, pasal: [{ uuKode: "UU_ITE", uuSingkatan: "UU ITE", nomor: "30 jo. 46" }], buktiElektronikUtama: true, indikasiAliranDana: true }, set.aturan, set);
    assert.equal(h.jenisUtama, "TIPIDSIBER");
    assert.deepEqual(h.pendukung, ["TIPIDEKSUS"]);
  });

  await uji("Kata kunci dicocokkan per kata utuh ('akun' tidak cocok dengan 'akuntan')", async () => {
    const aturan: AturanRingkas[] = [{ id: "x", jenisSinyal: "KATA_KUNCI", nilai: "akun", jenisRoom: "A", peranRoom: "UTAMA", bobot: 10, keterangan: null }];
    assert.equal(hitungSkor({ ...kosong, teks: "Akuntan perusahaan" }, aturan, set).jenisUtama, null);
    assert.equal(hitungSkor({ ...kosong, teks: "Akun media sosial" }, aturan, set).jenisUtama, "A");
  });

  // ───────────── Fase 3: perkara & penempatan (database) ─────────────
  const penyidikUm = await pengguna("penyidik-um");
  const kasubditUm = await pengguna("kasubdit-um");

  await uji("US-09: penyidik Tipidum melaporkan akses ilegal → otomatis ke Tipidsiber, di luar cakupan pembuat", async () => {
    const r = await buatPerkara(penyidikUm, input({ pasal: [{ pasalId: await pasalId("UU_ITE", "30 jo. 46") }], buktiElektronikUtama: true }));
    assert.equal(r.penempatan.status, "DITEMPATKAN");
    assert.match(r.penempatan.jalur!, /Dit Tipidsiber/);
    assert.match(r.penempatan.alasan, /UU ITE \(\+60\)/);
    assert.equal(await terlihat("penyidik-um", r.perkaraId), false);
    assert.equal(await terlihat("direktur", r.perkaraId), true);
    const pn = await db.penempatan.findFirstOrThrow({ where: { perkaraId: r.perkaraId } });
    assert.equal(pn.setAturanId, set.id); // versi aturan tercatat
  });

  await uji("B-02: tempus sebelum 2 Jan 2026 tanpa alasan → ditolak", async () => {
    await tolak(async () => buatPerkara(penyidikUm, input({ tempusMulai: "2025-11-01T10:00", pasal: [{ pasalId: await pasalId("KUHP_BARU", "476"), diterapkan: "LAMA" }] })), /alasan pemilihan pasal/);
  });

  await uji("B-02: peralihan menyimpan pasal lama (diterapkan) & baru (pembanding) berdampingan", async () => {
    const r = await buatPerkara(penyidikUm, input({
      tempusMulai: "2025-11-01T10:00",
      pasal: [{ pasalId: await pasalId("KUHP_BARU", "476"), diterapkan: "LAMA", alasanPeralihan: "Uji: penerapan KUHP lama karena dinilai lebih menguntungkan tersangka." }],
    }));
    const p = await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId }, include: { pasal: { include: { pasalVersi: { include: { pasal: true } }, pembandingVersi: { include: { pasal: true } } } } } });
    assert.equal(p.rezimKuhp, "PERALIHAN");
    assert.equal(p.pasal[0].pasalVersi.pasal.nomor, "362");
    assert.equal(p.pasal[0].pembandingVersi?.pasal.nomor, "476");
    assert.equal(p.pasal[0].diterapkan, "LAMA");
  });

  await uji("Pasal KUHP lama tidak bisa dipilih langsung; UU khusus yang belum berlaku pada tempus ditolak", async () => {
    await tolak(async () => buatPerkara(penyidikUm, input({ pasal: [{ pasalId: await pasalId("KUHP_LAMA", "362") }] })), /KUHP baru/);
    await tolak(async () => buatPerkara(penyidikUm, input({ tempusMulai: "2021-03-01T10:00", pasal: [{ pasalId: await pasalId("UU_TPKS", "6 huruf b") }] })), /belum berlaku/);
  });

  await uji("NIK: disimpan terenkripsi + hash; tanggal lahir & jenis kelamin diturunkan; NIK tidak sah ditolak", async () => {
    await tolak(async () => buatPerkara(penyidikUm, input({ pasal: [], pihak: [{ kunci: "a", peran: "PELAPOR", jenis: "ORANG", nama: "X", nik: "123" }] })), /NIK|pasal/);
    const nik = "3174014505900001";
    const r = await buatPerkara(penyidikUm, input({ pasal: [{ pasalId: await pasalId("KUHP_BARU", "476") }], pihak: [{ kunci: "a", peran: "PELAPOR", jenis: "ORANG", nama: "Ani", nik }] }));
    const ph = await db.pihak.findFirstOrThrow({ where: { perkaraId: r.perkaraId } });
    assert.ok(ph.nikTerenkripsi && !ph.nikTerenkripsi.includes(nik));
    assert.equal(ph.nikHash, hashNik(nik));
    assert.equal(ph.jenisKelamin, "P");
    assert.equal(ph.tanggalLahir?.toISOString().slice(0, 10), "1990-05-05");
  });

  await uji("Korban anak (dari NIK) → PPA-PPO; nama disamarkan", async () => {
    const r = await buatPerkara(penyidikUm, input({
      uraian: "Korban mengalami kekerasan oleh orang dewasa di lingkungan rumah.", pasal: [{ pasalId: await pasalId("KUHP_BARU", "466 ayat (1)") }],
      pihak: [{ kunci: "a", peran: "KORBAN", jenis: "ORANG", nama: "Budi Kecil", nik: "3201011203140002" }],
    }));
    assert.match(r.penempatan.jalur!, /PPA-PPO/);
    const ph = await db.pihak.findFirstOrThrow({ where: { perkaraId: r.perkaraId } });
    assert.equal(namaTampil(ph, new Date("2026-11-01")), "B.K. (disamarkan)");
  });

  await uji("Korporasi sebagai subjek + pengurus; korporasi ber-NIK ditolak", async () => {
    await tolak(async () => buatPerkara(penyidikUm, input({ pihak: [{ kunci: "a", peran: "TERSANGKA", jenis: "KORPORASI", nama: "PT X", nik: "3174014505900001" }] })), /korporasi tidak memiliki NIK|pasal/);
    const r = await buatPerkara(penyidikUm, input({
      pasal: [{ pasalId: await pasalId("KUHP_BARU", "486") }],
      pihak: [{ kunci: "k", peran: "TERSANGKA", jenis: "KORPORASI", nama: "PT Contoh Makmur" }, { kunci: "o", peran: "TERSANGKA", jenis: "ORANG", nama: "Direktur PT", pengurusDariKunci: "k" }],
    }));
    const o = await db.pihak.findFirstOrThrow({ where: { perkaraId: r.perkaraId, jenis: "ORANG" }, include: { pengurusDari: true } });
    assert.equal(o.pengurusDari?.nama, "PT Contoh Makmur");
  });

  await uji("Nomor LP ganda ditolak", async () => {
    const i = input({ pasal: [{ pasalId: await pasalId("KUHP_BARU", "476") }] });
    await buatPerkara(penyidikUm, i);
    await tolak(async () => buatPerkara(penyidikUm, i), /sudah terdaftar/);
  });

  let idTriase = "";
  await uji("RM-11: sinyal bertentangan → triase; pembuat tetap melihat, penyidik lain tidak", async () => {
    const r = await buatPerkara(penyidikUm, input({ uraian: "Korban membeli barang lewat aplikasi marketplace lalu penjual menghilang.", pasal: [{ pasalId: await pasalId("KUHP_BARU", "492") }], buktiElektronikUtama: true }));
    idTriase = r.perkaraId;
    assert.equal(r.penempatan.status, "TRIASE");
    const p = await db.perkara.findUniqueOrThrow({ where: { id: idTriase } });
    assert.equal(p.unitId, null);
    assert.equal(p.kandidatRoomIds.length, 2);
    assert.equal(await terlihat("penyidik-um", idTriase), true);
    assert.equal(await terlihat("penyidik", idTriase), false);
    assert.equal(await terlihat("kasubdit-um", idTriase), true);
  });

  await uji("US-10: wewenang triase — Kasubdit/Direktur kandidat ya; penyidik & Polda lain tidak", async () => {
    const p = await db.perkara.findUniqueOrThrow({ where: { id: idTriase } });
    assert.equal(await bolehPutuskanTriase(kasubditUm, p.kandidatRoomIds), true);
    assert.equal(await bolehPutuskanTriase(await pengguna("kasubdit"), p.kandidatRoomIds), true);
    assert.equal(await bolehPutuskanTriase(penyidikUm, p.kandidatRoomIds), false);
    assert.equal(await bolehPutuskanTriase(await pengguna("kasubdit-pmj-siber"), p.kandidatRoomIds), false);
  });

  await uji("US-10: konfirmasi hanya dari usulan sistem; Kasubdit memilih → unit di subditnya", async () => {
    const p = await db.perkara.findUniqueOrThrow({ where: { id: idTriase } });
    const luar = await db.room.findUniqueOrThrow({ where: { kode: "BARESKRIM.KOR" } });
    await tolak(async () => konfirmasiTriase(kasubditUm, idTriase, luar.id, ""), /usulan sistem/);
    const um = await db.room.findUniqueOrThrow({ where: { kode: "BARESKRIM.UM" } });
    assert.ok(p.kandidatRoomIds.includes(um.id));
    const r = await konfirmasiTriase(kasubditUm, idTriase, um.id, "Modus konvensional, aplikasi hanya sarana iklan");
    assert.match(r.jalur, /Dit Tipidum › Subdit I › Unit 1/);
    const setelah = await db.perkara.findUniqueOrThrow({ where: { id: idTriase } });
    assert.equal(setelah.statusPenempatan, "DITEMPATKAN");
    const pn = await db.penempatan.findFirstOrThrow({ where: { perkaraId: idTriase, status: "DIKONFIRMASI" } });
    assert.equal(pn.diputuskanOlehId, kasubditUm.id);
    assert.equal(await db.auditLog.count({ where: { aksi: "TRIASE_DIKONFIRMASI", objekId: idTriase } }), 1);
  });

  await uji("Pembuat melengkapi data saat triase → keyakinan cukup → ditempatkan otomatis", async () => {
    const r = await buatPerkara(penyidikUm, input({ uraian: "Korban membeli barang lewat aplikasi marketplace lalu penjual menghilang.", pasal: [{ pasalId: await pasalId("KUHP_BARU", "492") }], buktiElektronikUtama: true }));
    assert.equal(r.penempatan.status, "TRIASE");
    const p = await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } });
    const u = await ubahPerkara(penyidikUm, r.perkaraId, input({
      nomorLp: p.nomorLp, uraian: "Korban membeli barang lewat aplikasi marketplace lalu penjual menghilang; akun penjual palsu.", buktiElektronikUtama: true,
      pasal: [{ pasalId: await pasalId("KUHP_BARU", "492") }, { pasalId: await pasalId("UU_ITE", "28 ayat (1) jo. 45A ayat (1)") }],
    }));
    assert.equal(u.penempatan.status, "DITEMPATKAN");
    assert.equal(await db.penempatan.count({ where: { perkaraId: r.perkaraId, status: "DIGANTIKAN" } }), 1);
  });

  await uji("RM-10: data berubah menunjuk room lain → usulan pelimpahan (perkara belum pindah)", async () => {
    const r = await buatPerkara(penyidikUm, input({ uraian: "Pencurian barang di gudang perusahaan pada malam hari oleh orang tak dikenal.", pasal: [{ pasalId: await pasalId("KUHP_BARU", "476") }] }));
    assert.match(r.penempatan.jalur!, /Tipidum/);
    const asal = (await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } })).unitId;
    const ubahKeSiber = async (uraian: string) => ubahPerkara(penyidikUm, r.perkaraId, input({
      nomorLp: (await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } })).nomorLp, uraian, buktiElektronikUtama: true,
      pasal: [{ pasalId: await pasalId("UU_ITE", "30 jo. 46") }],
    }));
    const u = await ubahKeSiber("Ternyata pelaku meretas sistem gudang dan mengakses data persediaan perusahaan secara tidak sah.");
    assert.equal(u.penempatan.status, "USULAN_PELIMPAHAN");
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } })).unitId, asal);
    const usulan = await db.penempatan.findFirstOrThrow({ where: { perkaraId: r.perkaraId, status: "USULAN_PELIMPAHAN" } });

    // Hanya atasan room asal; menolak wajib beralasan
    await tolak(async () => putuskanPelimpahan(await pengguna("kasubdit"), usulan.id, true, ""), /tidak berwenang/);
    await tolak(async () => putuskanPelimpahan(kasubditUm, usulan.id, false, "x"), /Alasan penolakan/);
    await putuskanPelimpahan(kasubditUm, usulan.id, false, "Akses ilegal hanya sarana; fokus pencurian fisik");
    // Analisis sama persis tidak diusulkan ulang
    const lagi = await ubahKeSiber("Ternyata pelaku meretas sistem gudang dan mengakses data persediaan perusahaan secara tidak sah.");
    assert.equal(lagi.penempatan.status, "TETAP");
    // Fakta baru (akun) → usulan baru → disetujui → pindah ke Siber
    const baru = await ubahKeSiber("Pelaku meretas sistem gudang memakai akun administrator curian dan mengakses data secara tidak sah.");
    assert.equal(baru.penempatan.status, "USULAN_PELIMPAHAN");
    const u2 = await db.penempatan.findFirstOrThrow({ where: { perkaraId: r.perkaraId, status: "USULAN_PELIMPAHAN" } });
    const hasil = await putuskanPelimpahan(kasubditUm, u2.id, true, "Setuju, dominan siber");
    assert.match(hasil!.jalur, /Tipidsiber/);
    assert.equal(await terlihat("penyidik-um", r.perkaraId), false);
  });

  await uji("Hanya penyidik/kanit unit pemilik yang bisa mengubah (lainnya ditolak & diaudit)", async () => {
    const r = await buatPerkara(penyidikUm, input({ pasal: [{ pasalId: await pasalId("KUHP_BARU", "476") }] }));
    const p = await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } });
    await tolak(async () => ubahPerkara(await pengguna("penyidik"), r.perkaraId, input({ nomorLp: p.nomorLp, pasal: [{ pasalId: await pasalId("KUHP_BARU", "476") }] })), /tidak berwenang/);
    assert.ok(await db.auditLog.count({ where: { aksi: "AKSES_DITOLAK", objekId: r.perkaraId } }));
  });

  await uji("Kesatuan: perkara Polda tetap di Polda (anak korban → Subdit Renakta PMJ, bukan Dit PPA Bareskrim)", async () => {
    const r = await buatPerkara(await pengguna("penyidik-pmj"), input({
      pasal: [{ pasalId: await pasalId("UU_PA", "76E jo. 82 ayat (1)") }], pihak: [{ kunci: "a", peran: "KORBAN", jenis: "ORANG", nama: "Anak", tanggalLahir: "2015-01-01" }],
    }));
    assert.match(r.penempatan.jalur!, /Polda Metro Jaya › Ditreskrimum › Subdit Renakta/);
  });

  await uji("Tidak ada room jenis tujuan di kesatuan → triase dengan alasan & kandidat cadangan", async () => {
    const r = await buatPerkara(await pengguna("penyidik-pmj"), input({ uraian: "Penangkapan pengedar sabu di indekos dengan barang bukti 20 gram.", pasal: [{ pasalId: await pasalId("UU_NARKOTIKA", "114 ayat (1)") }] }));
    assert.equal(r.penempatan.status, "TRIASE");
    assert.match(r.penempatan.alasan, /Tidak ada room TIPIDNARKOBA di Polda Metro Jaya/);
    const p = await db.perkara.findUniqueOrThrow({ where: { id: r.perkaraId } });
    assert.ok(p.kandidatRoomIds.length >= 1);
  });

  await bersihkan();
  console.log(`\n${lulus} uji lulus${process.exitCode ? ", ada yang GAGAL" : ""}`);
}

main().finally(() => db.$disconnect());
