/**
 * Pemuat data awal basis data hukum (data/hukum). Hanya MENAMBAH yang belum ada — setelah dimuat,
 * data dikelola tim hukum lewat UI (versi + tanggal berlaku), bukan lewat file.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "../db";
import { catatAudit } from "../audit";
import { urutanDariNomor } from "./versi";

const tgl = z.string().transform((s) => new Date(s + "T00:00:00+07:00"));
const skemaUU = z.array(z.object({ kode: z.string(), nama: z.string(), singkatan: z.string(), nomor: z.string(), jenis: z.enum(["KUHP", "KHUSUS"]), berlakuMulai: tgl, berlakuSampai: tgl.optional() }));
const angka = z.number().int().nullish();
const skemaPasal = z.array(
  z.object({
    uu: z.string(), nomor: z.string(), judul: z.string(), rumusan: z.string(), unsur: z.array(z.string()).min(1),
    pidanaMati: z.boolean().optional(), seumurHidup: z.boolean().optional(),
    penjaraMinBulan: angka, penjaraMaksBulan: angka, kategoriDendaMin: angka, kategoriDendaMaks: angka,
    dendaMinRupiah: angka, dendaMaksRupiah: angka, catatanAncaman: z.string().nullish(),
    ahliSaran: z.array(z.string()).optional(), catatan: z.string().optional(),
  }),
);
const skemaAturan = z.object({
  skorCukup: z.number(), ambangKeyakinan: z.number(), skorPendukungMin: z.number(), berlakuMulai: tgl, catatan: z.string().optional(),
  aturan: z.array(z.object({ jenisSinyal: z.string(), nilai: z.string(), jenisRoom: z.string(), peranRoom: z.enum(["UTAMA", "PENDUKUNG"]), bobot: z.number().int(), keterangan: z.string().nullish() })),
});

export async function muatDataHukum(dir = path.join(process.cwd(), "data/hukum")) {
  const baca = async (f: string) => JSON.parse(await readFile(path.join(dir, f), "utf8"));
  const hasil = { uu: 0, pasal: 0, pemetaan: 0, denda: 0, aturan: 0 };

  for (const u of skemaUU.parse(await baca("uu.json"))) {
    if (await db.undangUndang.findUnique({ where: { kode: u.kode } })) continue;
    await db.undangUndang.create({ data: u });
    hasil.uu++;
  }
  const uu = await db.undangUndang.findMany();
  for (const p of skemaPasal.parse(await baca("pasal.json"))) {
    if (await db.pasal.findUnique({ where: { uuKode_nomor: { uuKode: p.uu, nomor: p.nomor } } })) continue;
    const { uu: uuKode, nomor, unsur, ...v } = p;
    await db.pasal.create({
      data: {
        uuKode, nomor, urutan: urutanDariNomor(nomor),
        versi: {
          create: {
            ...v,
            dendaMinRupiah: v.dendaMinRupiah == null ? null : BigInt(v.dendaMinRupiah),
            dendaMaksRupiah: v.dendaMaksRupiah == null ? null : BigInt(v.dendaMaksRupiah),
            ahliSaran: v.ahliSaran ?? [],
            versi: 1, status: "TERBIT", diterbitkanPada: new Date(),
            berlakuMulai: uu.find((x) => x.kode === uuKode)!.berlakuMulai,
            unsur: { create: unsur.map((teks, i) => ({ urutan: i + 1, teks })) },
          },
        },
      },
    });
    hasil.pasal++;
  }
  const pemetaan = z.array(z.tuple([z.string(), z.string()])).parse(await baca("pemetaan.json"));
  for (const [lama, baru] of pemetaan) {
    const pl = await db.pasal.findUnique({ where: { uuKode_nomor: { uuKode: "KUHP_LAMA", nomor: lama } } });
    const pb = await db.pasal.findUnique({ where: { uuKode_nomor: { uuKode: "KUHP_BARU", nomor: baru } } });
    if (!pl || !pb) throw new Error(`Pemetaan ${lama} → ${baru}: pasal tidak ditemukan`);
    const r = await db.pemetaanPasal.createMany({ data: [{ pasalLamaId: pl.id, pasalBaruId: pb.id, catatan: "Contoh PRD — verifikasi" }], skipDuplicates: true });
    hasil.pemetaan += r.count;
  }
  if (!(await db.setKategoriDenda.count())) {
    const d = z.object({ dasarHukum: z.string(), berlakuMulai: tgl, nominal: z.array(z.number()).length(8) }).parse(await baca("kategori-denda.json"));
    await db.setKategoriDenda.create({ data: { ...d, nominal: d.nominal.map(BigInt), versi: 1, status: "TERBIT", diterbitkanPada: new Date() } });
    hasil.denda = 1;
  }
  if (!(await db.setAturanPenempatan.count())) {
    const a = skemaAturan.parse(await baca("aturan-penempatan.json"));
    const { aturan, ...set } = a;
    await db.setAturanPenempatan.create({
      data: { ...set, versi: 1, status: "TERBIT", diterbitkanPada: new Date(), aturan: { create: aturan.map((x) => ({ ...x, jenisSinyal: x.jenisSinyal as never, keterangan: x.keterangan ?? null })) } },
    });
    hasil.aturan = aturan.length;
  }
  await catatAudit({ aksi: "MUAT_DATA_HUKUM_AWAL", objekJenis: "BasisDataHukum", detail: hasil });
  return hasil;
}
