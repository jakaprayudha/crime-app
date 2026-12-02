/** Memuat jenis dokumen & bagian berkas dari data/berkas/jenis-dokumen.json (menambah/memperbarui; tidak menghapus). */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BagianBerkas, JenisAlatBukti } from "@prisma/client";
import { db } from "../db";

export const BUTIR_FORMIL = ["TTD", "CAP", "TANGGAL", "NOMOR"] as const;

const skema = z.array(z.object({
  kode: z.string().regex(/^[A-Z0-9_]+$/), nama: z.string(), bagian: z.nativeEnum(BagianBerkas), urutan: z.number().int(),
  ringkasanPenanganan: z.string().optional(), perluPihak: z.boolean().optional(),
  alatBukti: z.nativeEnum(JenisAlatBukti).optional(), formil: z.array(z.enum(BUTIR_FORMIL)).default([]),
  wajibBerkas: z.boolean().optional(), pasangan: z.string().optional(),
}));

export async function muatJenisDokumen(file = path.join(process.cwd(), "data/berkas/jenis-dokumen.json")) {
  const daftar = skema.parse(JSON.parse(await readFile(file, "utf8")));
  const kode = new Set(daftar.map((j) => j.kode));
  for (const j of daftar) if (j.pasangan && !kode.has(j.pasangan)) throw new Error(`${j.kode}: pasangan ${j.pasangan} tidak dikenal`);
  for (const j of daftar) {
    const data = {
      nama: j.nama, bagian: j.bagian, urutan: j.urutan, ringkasanPenanganan: j.ringkasanPenanganan ?? null, perluPihak: j.perluPihak ?? false,
      alatBukti: j.alatBukti ?? null, formil: j.formil, wajibBerkas: j.wajibBerkas ?? false, pasangan: j.pasangan ?? null,
    };
    await db.jenisDokumen.upsert({ where: { kode: j.kode }, update: data, create: { kode: j.kode, ...data } });
  }
  return daftar.length;
}
