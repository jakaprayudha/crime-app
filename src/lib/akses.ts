/**
 * Cakupan room per peran (RM-02). Semua query data perkara WAJIB lewat wherePerkara()/ambilPerkaraTerlihat().
 * - Penyidik, Kanit: unitnya saja
 * - Kasubdit: semua unit di subditnya
 * - Direktur, Mindik: seluruh direktorat (Mindik terbatas pada sampul & penomoran)
 * - Wassidik: lintas room, hanya baca
 * - Ahli, Pengelola Aturan: tidak ada akses perkara lewat room (Ahli lewat permintaan, fase 11)
 */
import type { Pengguna, Perkara, Prisma, Room } from "@prisma/client";
import { db } from "./db";
import { TINGKAT_SAH } from "./organisasi/peran-dari-jabatan";
import { catatAudit } from "./audit";

export type Cakupan =
  | { jenis: "SEMUA" }
  | { jenis: "ROOM"; akar: Room; roomIds: string[] }
  | { jenis: "TIDAK_ADA"; alasan: string };

/** Room + seluruh turunannya (berdasarkan kode hierarkis). */
export async function subpohon(room: Room): Promise<Room[]> {
  return db.room.findMany({
    where: { OR: [{ id: room.id }, { kode: { startsWith: room.kode + "." } }] },
    orderBy: { kode: "asc" },
  });
}

export async function cakupan(p: Pengguna): Promise<Cakupan> {
  if (p.peran === "WASSIDIK") return { jenis: "SEMUA" };
  const sah = TINGKAT_SAH[p.peran];
  if (!sah) return { jenis: "TIDAK_ADA", alasan: "Peran ini tidak mengakses perkara lewat room" };
  if (!p.roomId) return { jenis: "TIDAK_ADA", alasan: "Belum ditempatkan di room mana pun" };
  const room = await db.room.findUnique({ where: { id: p.roomId } });
  if (!room || !room.aktif) return { jenis: "TIDAK_ADA", alasan: "Room tidak aktif" };
  if (!sah.includes(room.tingkat)) return { jenis: "TIDAK_ADA", alasan: "Tingkat room tidak sesuai peran" };
  const rooms = room.tingkat === "UNIT" ? [room] : await subpohon(room);
  return { jenis: "ROOM", akar: room, roomIds: rooms.map((r) => r.id) };
}

/**
 * Filter perkara yang terlihat. Selain perkara di unit dalam cakupan:
 * - pembuat (Penyidik/Kanit) tetap melihat perkaranya selama masih di antrean triase;
 * - Kasubdit/Direktur melihat perkara triase yang salah satu kandidat room-nya berkaitan dengan cakupannya.
 */
export async function wherePerkara(p: Pengguna): Promise<Prisma.PerkaraWhereInput> {
  const c = await cakupan(p);
  if (c.jenis === "SEMUA") return {};
  if (c.jenis === "TIDAK_ADA") return { id: { in: [] } };
  const atau: Prisma.PerkaraWhereInput[] = [{ unitId: { in: c.roomIds } }];
  if (p.peran === "PENYIDIK" || p.peran === "KANIT") atau.push({ dibuatOlehId: p.id, statusPenempatan: "TRIASE" });
  if (p.peran === "KASUBDIT" || p.peran === "DIREKTUR") {
    const induk = await jalurRoom(c.akar);
    atau.push({ statusPenempatan: "TRIASE", kandidatRoomIds: { hasSome: [...c.roomIds, ...induk.map((r) => r.id)] } });
  }
  return { OR: atau };
}

/** Boleh mengubah data perkara: Penyidik/Kanit di unit pemilik; pembuat selama triase. */
export async function bolehUbahPerkara(p: Pengguna, perkara: Pick<Perkara, "unitId" | "dibuatOlehId" | "statusPenempatan">) {
  if (perkara.statusPenempatan === "TRIASE") return perkara.dibuatOlehId === p.id;
  if (p.peran !== "PENYIDIK" && p.peran !== "KANIT") return false;
  const c = await cakupan(p);
  return c.jenis === "ROOM" && !!perkara.unitId && c.roomIds.includes(perkara.unitId);
}

/** Mindik hanya melihat sampul & penomoran berkas. */
export const tampilanTerbatas = (p: Pengguna) => p.peran === "MINDIK";

/** Ambil perkara bila terlihat oleh pengguna; bila tidak, catat AKSES_DITOLAK dan kembalikan null. */
export async function ambilPerkaraTerlihat(p: Pengguna, id: string) {
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] }, include: { unit: true, kesatuan: true } });
  if (!perkara) await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: id });
  return perkara as (Perkara & { unit: Room | null; kesatuan: Room }) | null;
}

/** Rantai room dari kesatuan sampai room ini. */
export async function jalurRoom(room: Pick<Room, "kode">): Promise<Room[]> {
  const seg = room.kode.split(".");
  const kode = seg.map((_, i) => seg.slice(0, i + 1).join("."));
  const rooms = await db.room.findMany({ where: { kode: { in: kode } } });
  return kode.map((k) => rooms.find((r) => r.kode === k)!).filter(Boolean);
}

export const teksJalur = (rooms: Pick<Room, "nama">[]) => rooms.map((r) => r.nama).join(" › ");

/** Konfigurasi yang berlaku: jenis milik room terdekat ke atas (RM-03, pewarisan). */
export async function konfigurasiUntukRoom(room: Pick<Room, "kode">) {
  const jalur = await jalurRoom(room);
  const sumber = [...jalur].reverse().find((r) => r.jenisKode);
  if (!sumber) return null;
  const konfig = await db.konfigurasiJenisRoom.findUnique({ where: { kode: sumber.jenisKode! } });
  return konfig ? { konfig, diwarisiDari: sumber } : null;
}

/** Pengguna yang aktivitasnya boleh dilihat di log audit oleh p (LOG_AUDIT). */
export async function whereAuditLog(p: Pengguna): Promise<Prisma.AuditLogWhereInput | null> {
  if (p.peran === "WASSIDIK") return {};
  if (p.peran !== "KASUBDIT" && p.peran !== "DIREKTUR") return null;
  const c = await cakupan(p);
  if (c.jenis !== "ROOM") return null;
  return {
    OR: [
      { pengguna: { roomId: { in: c.roomIds } } },
      { objekJenis: "Perkara", objekId: { in: (await db.perkara.findMany({ where: { unitId: { in: c.roomIds } }, select: { id: true } })).map((x) => x.id) } },
    ],
  };
}
