/** Memuat batas waktu penangkapan/penahanan (TH-02) dari data/hukum/batas-penahanan.json. Dapat dijalankan ulang (upsert). */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "../db";

const skema = z.object({
  versi: z.number().int().positive(),
  berlakuMulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  terverifikasi: z.boolean(),
  catatan: z.string().optional(),
  tahap: z.array(z.object({
    kode: z.string().regex(/^[A-Z0-9_]+$/), nama: z.string(), jenis: z.enum(["PENANGKAPAN", "PENAHANAN"]), hari: z.number().int().positive(),
    pemberi: z.enum(["PENYIDIK", "PENUNTUT_UMUM", "PENGADILAN"]), setelah: z.array(z.string()).min(1), kelompok: z.enum(["DEWASA", "ANAK", "SEMUA"]),
    syaratKhusus: z.string().optional(), dasarJenis: z.array(z.string()).min(1),
  })).min(1),
});

export async function muatBatasPenahanan(file = path.join(process.cwd(), "data/hukum/batas-penahanan.json")) {
  const d = skema.parse(JSON.parse(await readFile(file, "utf8")));
  const kode = new Set(d.tahap.map((t) => t.kode));
  const jenisDok = new Set((await db.jenisDokumen.findMany({ select: { kode: true } })).map((j) => j.kode));
  for (const t of d.tahap) {
    for (const s of t.setelah) if (s !== "AWAL" && !kode.has(s)) throw new Error(`${t.kode}: tahap sebelumnya ${s} tidak dikenal`);
    for (const j of t.dasarJenis) if (!jenisDok.has(j)) throw new Error(`${t.kode}: jenis dokumen ${j} belum dimuat (npm run muat:berkas)`);
  }
  for (const [i, t] of d.tahap.entries()) {
    const data = { ...t, syaratKhusus: t.syaratKhusus ?? null, urutan: i, versi: d.versi, berlakuMulai: new Date(d.berlakuMulai + "T00:00:00+07:00"), terverifikasi: d.terverifikasi, catatan: d.catatan ?? null };
    await db.batasPenahanan.upsert({ where: { kode: t.kode }, update: data, create: data });
  }
  return d.tahap.length;
}
