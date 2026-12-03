/**
 * Penyimpanan file berkas: berbasis isi (SHA-256), terenkripsi AES-256-GCM (PRD: enkripsi saat disimpan),
 * dan diperiksa integritasnya setiap kali dibaca (B-06, integritas bukti).
 * Format file: "BPF1" | iv (12) | tag (16) | ciphertext.
 *
 * Driver (env PENYIMPANAN_DRIVER):
 *  - "disk" (bawaan): folder PENYIMPANAN_DIR — laptop, VPS, Hostinger.
 *  - "vercel-blob": Vercel Blob dengan akses PRIVATE (otomatis di Vercel bila BLOB_READ_WRITE_TOKEN ada).
 *    Fungsi serverless Vercel tidak punya disk permanen, jadi disk tidak boleh dipakai di sana.
 * Enkripsi & pemeriksaan integritas selalu dilakukan aplikasi — penyedia penyimpanan hanya melihat ciphertext.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";

const MAGIC = Buffer.from("BPF1");

export class GalatIntegritas extends Error {}

export const direktoriPenyimpanan = () => process.env.PENYIMPANAN_DIR ?? path.join(process.cwd(), "storage");

export type DriverPenyimpanan = "disk" | "vercel-blob";
export function driverPenyimpanan(): DriverPenyimpanan {
  const d = env("PENYIMPANAN_DRIVER");
  if (d === "disk" || d === "vercel-blob") return d;
  return process.env.VERCEL && process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "disk";
}

/** Operasi mentah (byte terenkripsi) per driver. Bisa diganti di uji. */
export type OperasiMentah = {
  ada: (nama: string) => Promise<boolean>;
  tulis: (nama: string, data: Buffer) => Promise<void>;
  baca: (nama: string) => Promise<Buffer | null>;
};

const operasiDisk: OperasiMentah = {
  ada: (nama) => stat(path.join(direktoriPenyimpanan(), nama)).then(() => true, () => false),
  tulis: async (nama, data) => {
    const tujuan = path.join(direktoriPenyimpanan(), nama);
    await mkdir(path.dirname(tujuan), { recursive: true });
    const sementara = `${tujuan}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(sementara, data, { mode: 0o600 });
    await rename(sementara, tujuan); // atomik
  },
  baca: (nama) => readFile(path.join(direktoriPenyimpanan(), nama)).catch(() => null),
};

const operasiBlob: OperasiMentah = {
  ada: async (nama) => {
    const { head, BlobNotFoundError } = await import("@vercel/blob");
    try { await head(`berkas/${nama}`); return true; } catch (e) { if (e instanceof BlobNotFoundError) return false; throw e; }
  },
  tulis: async (nama, data) => {
    const { put } = await import("@vercel/blob");
    // Nama = hash isi → isi sama selalu menghasilkan ciphertext yang setara; menimpa aman (atomik di sisi Blob)
    await put(`berkas/${nama}`, data, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/octet-stream" });
  },
  baca: async (nama) => {
    const { get } = await import("@vercel/blob");
    const r = await get(`berkas/${nama}`, { access: "private", useCache: false });
    if (!r?.stream) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  },
};

let operasiUji: OperasiMentah | null = null;
/** Hanya untuk uji: ganti operasi penyimpanan (null = kembali ke driver sebenarnya). */
export function aturOperasiUji(o: OperasiMentah | null) { operasiUji = o; }

function operasi(): OperasiMentah {
  if (operasiUji) return operasiUji;
  if (driverPenyimpanan() === "vercel-blob") return operasiBlob;
  // Di Vercel, disk fungsi bersifat sementara → berkas akan hilang. Tolak dengan pesan yang jelas.
  if (process.env.VERCEL && !process.env.PENYIMPANAN_DIR) throw new Error("Penyimpanan berkas belum dikonfigurasi di Vercel: hubungkan Vercel Blob ke proyek (BLOB_READ_WRITE_TOKEN)");
  return operasiDisk;
}
// Vercel membatasi isi request fungsi 4,5 MB → bawaan 4 MB di sana
export const ukuranMaksByte = () => Number(process.env.UKURAN_MAKS_MB ?? (process.env.VERCEL ? 4 : 25)) * 1024 * 1024;

function kunciBerkas(): Buffer {
  const k = Buffer.from(env("KUNCI_ENKRIPSI") ?? "", "base64");
  if (k.length !== 32) throw new Error("KUNCI_ENKRIPSI harus 32 byte (base64)");
  return Buffer.from(hkdfSync("sha256", k, Buffer.alloc(0), "berkas-perkara:file", 32));
}

export const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Nama relatif file dari kunci (hanya hex → aman dari path traversal). */
function lokasi(kunci: string) {
  if (!/^[0-9a-f]{64}$/.test(kunci)) throw new Error("Kunci penyimpanan tidak sah");
  return `${kunci.slice(0, 2)}/${kunci.slice(2, 4)}/${kunci}.bpf`;
}

/** Menyimpan isi file; mengembalikan kunci (= sha256 isi asli). Isi yang sama hanya disimpan sekali. */
export async function simpanBerkas(isi: Buffer): Promise<{ kunci: string; sha256: string; ukuran: number }> {
  const hash = sha256(isi);
  const nama = lokasi(hash);
  const op = operasi();
  if (!(await op.ada(nama))) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", kunciBerkas(), iv);
    const sandi = Buffer.concat([c.update(isi), c.final()]);
    await op.tulis(nama, Buffer.concat([MAGIC, iv, c.getAuthTag(), sandi]));
  }
  return { kunci: hash, sha256: hash, ukuran: isi.length };
}

/** Membaca & mendekripsi; melempar GalatIntegritas bila file rusak/diubah atau hash tidak cocok. */
export async function bacaBerkas(kunci: string, sha256Harap: string): Promise<Buffer> {
  const data = await operasi().baca(lokasi(kunci));
  if (!data) throw new GalatIntegritas("File tidak ditemukan di penyimpanan");
  if (!data.subarray(0, 4).equals(MAGIC)) throw new GalatIntegritas("Format file penyimpanan tidak dikenal");
  let isi: Buffer;
  try {
    const d = createDecipheriv("aes-256-gcm", kunciBerkas(), data.subarray(4, 16));
    d.setAuthTag(data.subarray(16, 32));
    isi = Buffer.concat([d.update(data.subarray(32)), d.final()]);
  } catch {
    throw new GalatIntegritas("File penyimpanan telah berubah (autentikasi enkripsi gagal)");
  }
  if (sha256(isi) !== sha256Harap) throw new GalatIntegritas("Hash isi tidak cocok dengan hash tercatat");
  return isi;
}
