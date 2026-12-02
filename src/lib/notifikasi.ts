/**
 * Notifikasi dalam aplikasi (fase 7, R-04). Kanal email/SMS menyusul di fase 14.
 * Isi notifikasi TIDAK memuat identitas pihak (korban rentan): hanya nomor LP, nomor tindakan, dan tanggal.
 */
import type { Pengguna } from "@prisma/client";
import { db } from "./db";
import { antreKanal } from "./kanal/kirim";

export type IsiNotifikasi = { jenis: string; judul: string; isi: string; tautan?: string; kunci?: string };

/** Kirim ke beberapa pengguna. `kunci` (opsional) mencegah notifikasi ganda: satu kunci per penerima. */
export async function kirimNotifikasi(penerimaIds: (string | null | undefined)[], n: IsiNotifikasi) {
  const ids = [...new Set(penerimaIds.filter((x): x is string => !!x))];
  if (!ids.length) return 0;
  let n2 = 0;
  for (const penggunaId of ids) {
    const kunci = n.kunci ? `${n.kunci}:${penggunaId}` : null;
    if (kunci && (await db.notifikasi.findUnique({ where: { kunci } }))) continue;
    try {
      const baru = await db.notifikasi.create({ data: { penggunaId, jenis: n.jenis, judul: n.judul, isi: n.isi, tautan: n.tautan ?? null, kunci } });
      await antreKanal(baru); // email dinas & pesan singkat (fase 14)
      n2++;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // kunci ganda karena balapan → abaikan
    }
  }
  return n2;
}

/** Atasan langsung: Penyidik → Kanit unitnya (bila tidak ada, Kasubdit); Kanit → Kasubdit; Kasubdit → Direktur. */
export async function atasanDari(p: Pick<Pengguna, "id" | "peran" | "roomId">): Promise<Pengguna[]> {
  if (!p.roomId) return [];
  const room = await db.room.findUnique({ where: { id: p.roomId } });
  if (!room) return [];
  if (p.peran === "PENYIDIK") {
    const kanit = await db.pengguna.findMany({ where: { roomId: room.id, peran: "KANIT", aktif: true } });
    if (kanit.length) return kanit;
  }
  if (!room.indukId) return [];
  const peranAtasan = p.peran === "KASUBDIT" ? "DIREKTUR" : "KASUBDIT";
  return db.pengguna.findMany({ where: { roomId: room.indukId, peran: peranAtasan, aktif: true } });
}

/** Penyidik & Kanit aktif di unit pemilik perkara. */
export async function anggotaUnit(unitId: string | null) {
  if (!unitId) return [];
  return db.pengguna.findMany({ where: { roomId: unitId, peran: { in: ["PENYIDIK", "KANIT"] }, aktif: true } });
}

export async function jumlahBelumDibaca(penggunaId: string) {
  return db.notifikasi.count({ where: { penggunaId, dibaca: false } });
}

/** Anggota unit beserta atasan masing-masing (untuk kejadian penting perkara: P-19 masuk, P-21). */
export async function unitDanAtasan(unitId: string | null) {
  const anggota = await anggotaUnit(unitId);
  const atasan = (await Promise.all(anggota.map(atasanDari))).flat();
  return [...anggota, ...atasan].map((x) => x.id);
}
