/**
 * Penyimpanan file berkas: berbasis isi (SHA-256), terenkripsi AES-256-GCM (PRD: enkripsi saat disimpan),
 * dan diperiksa integritasnya setiap kali dibaca (B-06, integritas bukti).
 * Format file: "BPF1" | iv (12) | tag (16) | ciphertext.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const MAGIC = Buffer.from("BPF1");

export class GalatIntegritas extends Error {}

export const direktoriPenyimpanan = () => process.env.PENYIMPANAN_DIR ?? path.join(process.cwd(), "storage");
export const ukuranMaksByte = () => Number(process.env.UKURAN_MAKS_MB ?? 25) * 1024 * 1024;

function kunciBerkas(): Buffer {
  const k = Buffer.from(process.env.KUNCI_ENKRIPSI ?? "", "base64");
  if (k.length !== 32) throw new Error("KUNCI_ENKRIPSI harus 32 byte (base64)");
  return Buffer.from(hkdfSync("sha256", k, Buffer.alloc(0), "berkas-perkara:file", 32));
}

export const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Lokasi file dari kunci (hanya hex → aman dari path traversal). */
function lokasi(kunci: string) {
  if (!/^[0-9a-f]{64}$/.test(kunci)) throw new Error("Kunci penyimpanan tidak sah");
  return path.join(direktoriPenyimpanan(), kunci.slice(0, 2), kunci.slice(2, 4), `${kunci}.bpf`);
}

/** Menyimpan isi file; mengembalikan kunci (= sha256 isi asli). Isi yang sama hanya disimpan sekali. */
export async function simpanBerkas(isi: Buffer): Promise<{ kunci: string; sha256: string; ukuran: number }> {
  const hash = sha256(isi);
  const tujuan = lokasi(hash);
  const sudahAda = await stat(tujuan).then(() => true, () => false);
  if (!sudahAda) {
    await mkdir(path.dirname(tujuan), { recursive: true });
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", kunciBerkas(), iv);
    const sandi = Buffer.concat([c.update(isi), c.final()]);
    const sementara = `${tujuan}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(sementara, Buffer.concat([MAGIC, iv, c.getAuthTag(), sandi]), { mode: 0o600 });
    await rename(sementara, tujuan); // atomik
  }
  return { kunci: hash, sha256: hash, ukuran: isi.length };
}

/** Membaca & mendekripsi; melempar GalatIntegritas bila file rusak/diubah atau hash tidak cocok. */
export async function bacaBerkas(kunci: string, sha256Harap: string): Promise<Buffer> {
  let data: Buffer;
  try {
    data = await readFile(lokasi(kunci));
  } catch {
    throw new GalatIntegritas("File tidak ditemukan di penyimpanan");
  }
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
