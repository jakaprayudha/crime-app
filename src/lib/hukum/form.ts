/** Parsing isian formulir basis data hukum. */
import { z } from "zod";

/** "YYYY-MM-DD" → tengah malam WIB. */
export const tanggalWib = (s: string) => new Date(s + "T00:00:00+07:00");

export function hariIniWib(): Date {
  const s = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  return tanggalWib(s);
}

export const isoTanggal = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

const angka = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).nullable());
const besar = z.preprocess((v) => (v === "" || v == null ? null : String(v).replace(/\D/g, "")), z.string().nullable()).transform((v) => (v ? BigInt(v) : null));
const centang = z.preprocess((v) => v === "on" || v === "true", z.boolean());

export const skemaIsiVersiPasal = z
  .object({
    judul: z.string().trim().min(3, "Nama tindak pidana wajib diisi"),
    rumusan: z.string().trim().min(10, "Rumusan pasal wajib diisi"),
    unsur: z.string().transform((s) => s.split("\n").map((x) => x.trim()).filter(Boolean)).pipe(z.array(z.string()).min(1, "Minimal satu unsur (satu per baris)")),
    pidanaMati: centang,
    seumurHidup: centang,
    penjaraMinBulan: angka,
    penjaraMaksBulan: angka,
    kategoriDendaMin: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(8).nullable()),
    kategoriDendaMaks: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(8).nullable()),
    dendaMinRupiah: besar,
    dendaMaksRupiah: besar,
    catatanAncaman: z.string().trim().transform((s) => s || null),
    ahliSaran: z.string().transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
    catatan: z.string().trim().transform((s) => s || null),
    berlakuMulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal berlaku wajib diisi").transform(tanggalWib),
  })
  .superRefine((v, ctx) => {
    if (v.penjaraMinBulan && v.penjaraMaksBulan && v.penjaraMinBulan > v.penjaraMaksBulan) ctx.addIssue({ code: "custom", message: "Penjara minimum melebihi maksimum" });
    if (v.kategoriDendaMin && v.kategoriDendaMaks && v.kategoriDendaMin > v.kategoriDendaMaks) ctx.addIssue({ code: "custom", message: "Kategori denda minimum melebihi maksimum" });
    if ((v.kategoriDendaMaks || v.kategoriDendaMin) && (v.dendaMaksRupiah || v.dendaMinRupiah)) ctx.addIssue({ code: "custom", message: "Pilih denda berkategori ATAU nominal rupiah, bukan keduanya" });
    if (!v.pidanaMati && !v.seumurHidup && !v.penjaraMaksBulan && !v.kategoriDendaMaks && !v.dendaMaksRupiah) ctx.addIssue({ code: "custom", message: "Ancaman pidana wajib diisi" });
  });

export const ambilForm = (f: FormData) => Object.fromEntries([...f.keys()].map((k) => [k, f.get(k)]));
