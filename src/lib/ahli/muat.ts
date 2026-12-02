/** Memuat bidang Ahli & templat pertanyaan (A-02) dari data/hukum/bidang-ahli.json. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "../db";

const skema = z.array(z.object({ kode: z.string().regex(/^[A-Z0-9_]+$/), nama: z.string(), dipakai: z.string(), templat: z.array(z.string().min(10)).min(1), uuTerkait: z.array(z.string()) }));

export async function muatBidangAhli(file = path.join(process.cwd(), "data/hukum/bidang-ahli.json")) {
  const d = skema.parse(JSON.parse(await readFile(file, "utf8")));
  for (const [i, b] of d.entries()) {
    const data = { nama: b.nama, dipakai: b.dipakai, templat: b.templat, uuTerkait: b.uuTerkait, urutan: i };
    await db.bidangAhli.upsert({ where: { kode: b.kode }, update: data, create: { kode: b.kode, ...data } });
  }
  return d.length;
}
