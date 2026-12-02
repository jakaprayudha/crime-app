/**
 * RM-04: perkara lintas room. Anggota room pendukung (hasil analisis penempatan) mendapat akses BACA terbatas pada bagian
 * berkas tertentu; setiap akses tercatat. Room utama tetap pemilik penuh.
 */
import type { BagianBerkas, Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { jalurRoom, wherePerkara } from "../akses";

/** Bagian berkas yang boleh dilihat room pendukung (mis. TPPU mendukung penipuan daring: LP, kronologis, BAP, barang bukti). */
export const BAGIAN_PENDUKUNG: BagianBerkas[] = ["LAPORAN", "KRONOLOGIS", "BAP", "BARANG_BUKTI"];
const PERAN = ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR"];

async function roomSaya(p: Pengguna) {
  if (!PERAN.includes(p.peran) || !p.roomId) return [];
  const r = await db.room.findUnique({ where: { id: p.roomId } });
  return r ? (await jalurRoom(r)).map((x) => x.id) : [];
}

/** Perkara di mana room pengguna (atau induknya) menjadi room pendukung, di luar perkara yang sudah terlihat penuh. */
export async function perkaraPendukung(p: Pengguna) {
  const ids = await roomSaya(p);
  if (!ids.length) return [];
  const penuh = await wherePerkara(p);
  return db.perkara.findMany({ where: { AND: [{ pendukungRoomIds: { hasSome: ids } }, { NOT: penuh }] }, include: { unit: true }, orderBy: { dibuatPada: "desc" } });
}

export async function aksesPendukung(p: Pengguna, perkaraId: string) {
  const ids = await roomSaya(p);
  const perkara = ids.length ? await db.perkara.findFirst({ where: { id: perkaraId, pendukungRoomIds: { hasSome: ids } } }) : null;
  await catatAudit({ aksi: perkara ? "AKSES_PENDUKUNG" : "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { lintasRoom: true } });
  return perkara;
}
