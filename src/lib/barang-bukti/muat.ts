/** Memuat kategori barang bukti & panduan penanganan khusus (BB-05) dari data/hukum/kategori-bb.json. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "../db";

const skema = z.object({
  catatan: z.string().optional(),
  kategori: z.array(z.object({ kode: z.string().regex(/^[A-Z0-9_]+$/), nama: z.string(), khusus: z.boolean().optional(), elektronik: z.boolean().optional(), panduan: z.string().optional(), batasHari: z.number().int().positive().optional() })).min(1),
});

export async function muatKategoriBb(file = path.join(process.cwd(), "data/hukum/kategori-bb.json")) {
  const d = skema.parse(JSON.parse(await readFile(file, "utf8")));
  for (const [i, k] of d.kategori.entries()) {
    const data = { nama: k.nama, khusus: k.khusus ?? false, elektronik: k.elektronik ?? false, panduan: k.panduan ?? null, batasHari: k.batasHari ?? null, urutan: i };
    await db.kategoriBarangBukti.upsert({ where: { kode: k.kode }, update: data, create: { kode: k.kode, ...data } });
  }
  return d.kategori.length;
}
