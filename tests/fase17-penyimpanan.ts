/**
 * Uji driver penyimpanan (dipakai Vercel Blob): enkripsi tetap di aplikasi, penyedia hanya melihat ciphertext,
 * integritas diperiksa saat dibaca, isi sama disimpan sekali, dan pemilihan driver otomatis.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { env, envBool } from "../src/lib/env";
import { modeDemo } from "../src/lib/demo";
import { aturOperasiUji, bacaBerkas, driverPenyimpanan, GalatIntegritas, simpanBerkas, type OperasiMentah } from "../src/lib/penyimpanan";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try { await fn(); lulus++; console.log(`✓ ${nama}`); } catch (e) { console.log(`✗ ${nama}\n   ${(e as Error).stack?.split("\n").slice(0, 4).join("\n   ")}`); process.exitCode = 1; }
}

const gudang = new Map<string, Buffer>();
let tulis = 0;
const palsu: OperasiMentah = {
  ada: async (n) => gudang.has(n),
  tulis: async (n, d) => { tulis++; gudang.set(n, Buffer.from(d)); },
  baca: async (n) => gudang.get(n) ?? null,
};

async function main() {
  // Uji ini tidak memakai database (tidak memuat .env lewat Prisma) → kunci uji acak bila belum ada
  process.env.KUNCI_ENKRIPSI ||= randomBytes(32).toString("base64");
  aturOperasiUji(palsu);
  const isi = Buffer.from("BERITA ACARA PEMERIKSAAN SAKSI — Nama : Wahyu Hidayat, NIK 3273010405850001");

  await uji("penyedia hanya menerima ciphertext; nama objek = hash isi (tanpa nama file asli)", async () => {
    const r = await simpanBerkas(isi);
    const [nama, data] = [...gudang][0];
    assert.equal(nama, `${r.kunci.slice(0, 2)}/${r.kunci.slice(2, 4)}/${r.kunci}.bpf`);
    assert.equal(data.subarray(0, 4).toString(), "BPF1");
    assert.ok(!data.includes(Buffer.from("Wahyu")) && !data.includes(Buffer.from("3273010405850001")), "isi asli tidak boleh terlihat oleh penyedia");
  });

  await uji("baca → dekripsi & cocokkan hash; isi sama tidak diunggah dua kali", async () => {
    const r = await simpanBerkas(isi);
    assert.equal(tulis, 1);
    assert.deepEqual(await bacaBerkas(r.kunci, r.sha256), isi);
  });

  await uji("objek diubah di penyedia → GalatIntegritas; objek hilang → GalatIntegritas", async () => {
    const r = await simpanBerkas(isi);
    const nama = [...gudang.keys()][0];
    const rusak = Buffer.from(gudang.get(nama)!); rusak[rusak.length - 1] ^= 1; gudang.set(nama, rusak);
    await assert.rejects(() => bacaBerkas(r.kunci, r.sha256), GalatIntegritas);
    gudang.clear();
    await assert.rejects(() => bacaBerkas(r.kunci, r.sha256), (e: Error) => e instanceof GalatIntegritas && /tidak ditemukan/.test(e.message));
  });

  await uji("pemilihan driver: disk bawaan; Vercel + token Blob → vercel-blob; bisa dipaksa lewat env", async () => {
    const simpan = { ...process.env };
    try {
      delete process.env.VERCEL; delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.PENYIMPANAN_DRIVER;
      assert.equal(driverPenyimpanan(), "disk");
      process.env.VERCEL = "1"; process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_x";
      assert.equal(driverPenyimpanan(), "vercel-blob");
      process.env.PENYIMPANAN_DRIVER = "disk";
      assert.equal(driverPenyimpanan(), "disk");
    } finally { process.env = simpan; }
  });

  await uji("di Vercel tanpa Blob & tanpa PENYIMPANAN_DIR: simpan ditolak dengan pesan jelas (bukan diam-diam hilang)", async () => {
    aturOperasiUji(null);
    const simpan = { ...process.env };
    try {
      process.env.VERCEL = "1"; delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.PENYIMPANAN_DIR; delete process.env.PENYIMPANAN_DRIVER;
      await assert.rejects(() => simpanBerkas(Buffer.from("x")), /hubungkan Vercel Blob/);
    } finally { process.env = simpan; }
  });

  await uji("env toleran: nilai berkutip dari panel hosting terbaca benar", async () => {
    const simpan = { ...process.env };
    try {
      process.env.X_UJI = '"true"'; assert.equal(env("X_UJI"), "true"); assert.equal(envBool("X_UJI", false), true);
      process.env.X_UJI = " 'false' "; assert.equal(envBool("X_UJI", true), false);
      process.env.X_UJI = "1"; assert.equal(envBool("X_UJI", false), true);
      process.env.X_UJI = "ngawur"; assert.equal(envBool("X_UJI", true), true, "nilai tak dikenal → bawaan");
      delete process.env.X_UJI; assert.equal(envBool("X_UJI", false), false);
      process.env.X_UJI = '"abc=="'; assert.equal(env("X_UJI"), "abc==", "kunci base64 berkutip");
    } finally { process.env = simpan; }
  });

  await uji("mode demo: otomatis di Vercel, mati di server lain, MODE_DEMO=false selalu menang", async () => {
    const simpan = { ...process.env };
    try {
      delete process.env.MODE_DEMO; delete process.env.VERCEL; (process.env as Record<string, string>).NODE_ENV = "production";
      assert.equal(modeDemo(), false, "server biasa tanpa MODE_DEMO → mati");
      process.env.VERCEL = "1"; assert.equal(modeDemo(), true, "Vercel → aktif");
      process.env.MODE_DEMO = '"false"'; assert.equal(modeDemo(), false, "MODE_DEMO=false mematikan walau di Vercel");
    } finally { process.env = simpan; }
  });

  console.log(`\n${lulus} uji lulus`);
}
main();
