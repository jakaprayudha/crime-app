import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./env";

function kunci(): Buffer {
  const k = env("KUNCI_ENKRIPSI");
  if (!k) throw new Error("KUNCI_ENKRIPSI belum diatur");
  const buf = Buffer.from(k, "base64");
  if (buf.length !== 32) throw new Error("KUNCI_ENKRIPSI harus 32 byte (base64)");
  return buf;
}

/** AES-256-GCM. Format: iv.tag.ciphertext (base64). */
export function enkripsi(teks: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", kunci(), iv);
  const isi = Buffer.concat([c.update(teks, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), isi].map((b) => b.toString("base64")).join(".");
}

export function dekripsi(data: string): string {
  const [iv, tag, isi] = data.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", kunci(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(isi), d.final()]).toString("utf8");
}
