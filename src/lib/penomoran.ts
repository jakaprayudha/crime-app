/** Penomoran surat per direktorat (RM-08). */
import type { Room } from "@prisma/client";
import { db } from "./db";

export const JENIS_SURAT = [
  { kode: "SP.Sidik", label: "Surat Perintah Penyidikan" },
  { kode: "SPDP", label: "Surat Pemberitahuan Dimulainya Penyidikan" },
  { kode: "SP.Kap", label: "Surat Perintah Penangkapan" },
  { kode: "SP.Han", label: "Surat Perintah Penahanan" },
  { kode: "SP.Dah", label: "Surat Perintah Penggeledahan" },
  { kode: "SP.Sita", label: "Surat Perintah Penyitaan" },
  { kode: "B.Ahli", label: "Surat Permintaan Keterangan Ahli" },
  { kode: "SP3", label: "Surat Perintah Penghentian Penyidikan" },
] as const;

export const FORMAT_BAWAAN = (jenis: string) => `${jenis}/{nomor}/{bulanRomawi}/{tahun}/{satuan}`;

const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
export const TOKEN_FORMAT = ["{nomor}", "{bulanRomawi}", "{bulan}", "{tahun}", "{satuan}"];

export function validasiFormat(format: string): string | null {
  if (!format.includes("{nomor}")) return "Format wajib memuat {nomor}";
  if (format.length > 120) return "Format terlalu panjang";
  const tokenTakDikenal = (format.match(/\{[^}]*\}/g) ?? []).filter((t) => !TOKEN_FORMAT.includes(t));
  if (tokenTakDikenal.length) return `Token tidak dikenal: ${tokenTakDikenal.join(", ")}`;
  return null;
}

/** Nama singkat satuan untuk nomor surat, mis. "Dit Tipidsiber" → "DitTipidsiber". */
export const singkatanSatuan = (direktorat: Pick<Room, "nama">) => direktorat.nama.replace(/\s+/g, "");

export function terapkanFormat(format: string, nomor: number, tanggal: Date, satuan: string) {
  return format
    .replaceAll("{nomor}", String(nomor))
    .replaceAll("{bulanRomawi}", ROMAWI[tanggal.getMonth()])
    .replaceAll("{bulan}", String(tanggal.getMonth() + 1).padStart(2, "0"))
    .replaceAll("{tahun}", String(tanggal.getFullYear()))
    .replaceAll("{satuan}", satuan);
}

/** Direktorat induk dari sebuah room (atau room itu sendiri bila direktorat). */
export async function direktoratDari(roomId: string): Promise<Room | null> {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room) return null;
  const segmen = room.kode.split(".");
  const kandidat = segmen.map((_, i) => segmen.slice(0, i + 1).join("."));
  return db.room.findFirst({ where: { kode: { in: kandidat }, tingkat: "DIREKTORAT" } });
}

/**
 * Mengambil nomor surat berikutnya secara atomik (aman untuk permintaan bersamaan).
 * Penghitung mulai dari 1 setiap tahun.
 */
export async function ambilNomorSurat(roomId: string, jenisSurat: string, tanggal = new Date()) {
  const dit = await direktoratDari(roomId);
  if (!dit) throw new Error("Room tidak berada di bawah direktorat");
  const fmt = await db.formatNomorSurat.findUnique({ where: { direktoratId_jenisSurat: { direktoratId: dit.id, jenisSurat } } });
  if (!fmt) throw new Error(`Format nomor ${jenisSurat} belum ada untuk ${dit.nama}`);
  const tahun = tanggal.getFullYear();
  const [{ terakhir }] = await db.$queryRaw<{ terakhir: number }[]>`
    INSERT INTO "PenghitungNomorSurat" ("formatId", "tahun", "terakhir") VALUES (${fmt.id}, ${tahun}, 1)
    ON CONFLICT ("formatId", "tahun") DO UPDATE SET "terakhir" = "PenghitungNomorSurat"."terakhir" + 1
    RETURNING "terakhir"`;
  return terapkanFormat(fmt.format, terakhir, tanggal, singkatanSatuan(dit));
}
