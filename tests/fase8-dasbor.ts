/**
 * Uji fase 8: dasbor (RM-06, R-05, US-03, US-06) & laporan bulanan per room.
 * Inti: angka dasbor = jumlah di daftar perkara untuk setiap peran (filter yang sama).
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { batasBulan, hitungDasbor, KATEGORI, laporanBulanan, laporanCsv, rtlsTepatWaktu, whereDaftar } from "../src/lib/dasbor";
import { hariWib, isoTanggal, tanggalWib } from "../src/lib/rtls/layanan";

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
const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
const hari = (n: number) => tanggalWib(isoTanggal(new Date(Date.now() + n * 86_400_000)));
const PERAN_UJI = ["penyidik", "penyidik2", "kanit", "kasubdit", "direktur", "wassidik", "penyidik-um", "kasubdit-um", "direktur-um", "penyidik-pmj", "kasubdit-pmj-siber"];

async function main() {
  await uji("US-06: untuk setiap peran, angka dasbor = jumlah di daftar perkara (total, per status, aktif, per unit)", async () => {
    for (const nrp of PERAN_UJI) {
      const p = await pengguna(nrp);
      const d = await hitungDasbor(p);
      const hitung = async (f = {}) => db.perkara.count({ where: await whereDaftar(p, f) });
      assert.equal(d.total, await hitung(), `${nrp}: total`);
      assert.equal(d.aktif, await hitung({ status: "AKTIF" }), `${nrp}: aktif`);
      for (const k of KATEGORI) assert.equal(d.jumlah[k], await hitung({ status: k }), `${nrp}: ${k}`);
      assert.equal(KATEGORI.reduce((n, k) => n + d.jumlah[k], 0), d.total, `${nrp}: status menjumlah ke total`);
      assert.equal(d.perUnit.reduce((n, u) => n + u.total, 0), d.total, `${nrp}: per unit menjumlah ke total`);
      for (const u of d.perUnit.filter((x) => x.unitId)) assert.equal(u.total, await hitung({ unitId: u.unitId! }), `${nrp}: unit ${u.nama}`);
    }
  });

  await uji("US-06: Kasubdit hanya melihat perkara subditnya; Wassidik semua; Penyidik unitnya", async () => {
    const ks = await hitungDasbor(await pengguna("kasubdit"));
    const units = await db.room.findMany({ where: { id: { in: ks.perUnit.map((u) => u.unitId).filter((x): x is string => !!x) } } });
    assert.ok(units.length && units.every((r) => r.kode.startsWith("BARESKRIM.SIBER.S1.")));
    const ws = await hitungDasbor(await pengguna("wassidik"));
    assert.equal(ws.total, await db.perkara.count());
    const pn = await hitungDasbor(await pengguna("penyidik"));
    assert.ok(pn.perUnit.filter((u) => u.unitId).every((u) => /Unit 1/.test(u.nama)));
    assert.ok(pn.total < ks.total && ks.total < ws.total);
  });

  await uji("RM-06: % RTLS tepat waktu — selesai ≤ tenggat ÷ (selesai + terbuka yang lewat tenggat)", async () => {
    const t = (status: string, tenggat: number, selesai: number | null, persetujuan = "DISETUJUI") => ({ status, persetujuan, tenggat: hari(tenggat), selesaiPada: selesai === null ? null : hari(selesai) });
    const r = rtlsTepatWaktu([
      t("SELESAI", -5, -6), t("SELESAI", -5, -5), t("SELESAI", -5, -2), // 2 tepat, 1 terlambat
      t("BERJALAN", -1, null), // lewat, belum selesai → terlambat
      t("BERJALAN", 5, null), // belum jatuh tempo → tidak dinilai
      t("BELUM_MULAI", -9, null, "MENUNGGU"), // belum disetujui → tidak dinilai
    ]);
    assert.deepEqual(r, { tepat: 2, dinilai: 4, persen: 50 });
    assert.equal(rtlsTepatWaktu([]).persen, null);
  });

  await uji("R-05/US-03: perkara berisiko & tindakan lewat/≤ H-3 tampil; tugas PJ", async () => {
    const [penyidik, kanit] = await Promise.all([pengguna("penyidik"), pengguna("kanit")]);
    const p103 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/103/" } } });
    const n = ((await db.tindakanRtls.aggregate({ where: { perkaraId: p103.id }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    const dasar = { perkaraId: p103.id, sumber: "LAINNYA" as const, pjId: penyidik.id, persetujuan: "DISETUJUI" as const, dibuatOlehId: penyidik.id };
    await db.tindakanRtls.createMany({ data: [
      { ...dasar, nomor: n, tindakan: "Tindakan lewat tenggat", tenggat: hari(-2) },
      { ...dasar, nomor: n + 1, tindakan: "Tindakan H-2", tenggat: hari(2) },
      { ...dasar, nomor: n + 2, tindakan: "Tindakan masih lama", tenggat: hari(20) },
      { ...dasar, nomor: n + 3, tindakan: "Tindakan menunggu", tenggat: hari(5), persetujuan: "MENUNGGU" },
    ] });
    const d = await hitungDasbor(kanit);
    const x = d.progres.find((y) => y.id === p103.id)!;
    assert.equal(x.risiko, "tinggi");
    assert.equal(x.lewat, 1);
    assert.equal(x.dekat, 1);
    assert.equal(x.menunggu, 1);
    assert.equal(x.persenRtls, 0);
    const judul = d.perhatian.filter((t) => t.perkaraId === p103.id).map((t) => t.tindakan);
    assert.deepEqual(judul, ["Tindakan lewat tenggat", "Tindakan H-2"], "urut dari yang paling mendesak, tanpa yang belum disetujui/masih lama");
    assert.equal(d.menungguPersetujuan, 1, "Kanit melihat tindakan yang menunggu persetujuannya");
    const pn = await hitungDasbor(penyidik);
    assert.ok(pn.tugasSaya.some((t) => t.tindakan === "Tindakan masih lama"));
    assert.equal(pn.menungguPersetujuan, 0, "pembuat tidak menghitung tindakannya sendiri");
  });

  await uji("Laporan bulanan: masuk, selesai P-21, tunggakan, rata-rata penyelesaian; total = jumlah baris", async () => {
    const ks = await pengguna("kasubdit");
    const p21 = await db.pengirimanBerkas.findFirstOrThrow({ where: { hasil: "P21", perkara: { nomorLp: { contains: "/101/" } } }, include: { perkara: true } });
    const bulan = isoTanggal(p21.tanggalHasil!).slice(0, 7);
    const l = await laporanBulanan(ks, bulan);
    for (const k of ["masuk", "selesaiP21", "tunggakan"] as const) assert.equal(l.baris.reduce((n, b) => n + b[k], 0), l.total[k], k);
    assert.ok(l.total.selesaiP21 >= 1);
    const u1 = l.baris.find((b) => /Unit 1/.test(b.nama))!;
    assert.equal(u1.selesaiP21, 1);
    assert.equal(u1.rataHari, hariWib(p21.tanggalHasil!) - hariWib(p21.perkara.tanggalLp));
    const { awal, akhir } = batasBulan(bulan);
    const semua = await db.perkara.findMany({ where: await whereDaftar(ks) });
    assert.equal(l.total.masuk, semua.filter((x) => x.tanggalLp >= awal && x.tanggalLp < akhir).length);
    assert.equal(l.total.tunggakan, semua.filter((x) => x.tanggalLp < akhir).length - l.total.selesaiP21);
    const sebelum = await laporanBulanan(ks, "2020-01");
    assert.equal(sebelum.total.masuk + sebelum.total.tunggakan + sebelum.total.selesaiP21, 0);
    const csv = laporanCsv(l);
    assert.match(csv, /"Room","Perkara masuk","Selesai P-21"/);
    assert.match(csv, /"Total"/);
    assert.throws(() => batasBulan("2026-13"), /tidak valid/);
    assert.deepEqual(batasBulan("2026-12"), { awal: new Date("2026-11-30T17:00:00Z"), akhir: new Date("2026-12-31T17:00:00Z") });
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
