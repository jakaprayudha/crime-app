/**
 * Penempatan perkara ke room (RM-09, RM-10, RM-11). Dipanggil setiap kali data perkara dibuat/berubah.
 * Tidak ada jalur lain untuk menentukan room perkara selain fungsi di file ini.
 */
import type { Pengguna, Prisma, Room } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { cakupan, jalurRoom, konfigurasiUntukRoom, subpohon, teksJalur } from "../akses";
import { punyaHak } from "../matriks-akses";
import { setAturanBerlaku } from "../hukum/versi";
import { usiaPada } from "../hukum/tanggal";
import { hitungSkor, ringkasAlasan, type DataAnalisis, type HasilSkor } from "./skor";

const kesatuanKode = (room: Pick<Room, "kode">) => room.kode.split(".")[0];

/** Room teratas berjenis `jenis` di dalam kesatuan (mis. Dit Tipidsiber di Bareskrim, Subdit Siber di Polda). */
export async function roomUntukJenis(kodeKesatuan: string, jenis: string): Promise<Room | null> {
  const rooms = await db.room.findMany({ where: { jenisKode: jenis, aktif: true, kode: { startsWith: kodeKesatuan + "." } } });
  return rooms.sort((a, b) => a.kode.split(".").length - b.kode.split(".").length || a.kode.localeCompare(b.kode))[0] ?? null;
}

/** Unit dengan beban perkara aktif paling sedikit; utamakan unit yang punya penyidik/kanit aktif. */
export async function pilihUnit(target: Room, batasDalam?: Room): Promise<Room | null> {
  const akar = batasDalam ?? target;
  const units = (await subpohon(akar)).filter((r) => r.tingkat === "UNIT" && r.aktif);
  if (!units.length) return null;
  const [beban, anggota] = await Promise.all([
    db.perkara.groupBy({ by: ["unitId"], where: { unitId: { in: units.map((u) => u.id) }, status: { not: "SELESAI" } }, _count: true }),
    db.pengguna.groupBy({ by: ["roomId"], where: { roomId: { in: units.map((u) => u.id) }, aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } }, _count: true }),
  ]);
  const bebanDari = (id: string) => beban.find((b) => b.unitId === id)?._count ?? 0;
  const berawak = units.filter((u) => anggota.some((a) => a.roomId === u.id));
  return (berawak.length ? berawak : units).sort((a, b) => bebanDari(a.id) - bebanDari(b.id) || a.kode.localeCompare(b.kode))[0];
}

export async function dataAnalisis(perkaraId: string): Promise<DataAnalisis> {
  const p = await db.perkara.findUniqueOrThrow({
    where: { id: perkaraId },
    include: { pihak: true, pasal: { include: { pasalVersi: { include: { pasal: { include: { uu: true } } } }, pembandingVersi: { include: { pasal: { include: { uu: true } } } } } } },
  });
  const pasal = p.pasal.flatMap((x) => [x.pasalVersi, ...(x.pembandingVersi ? [x.pembandingVersi] : [])]).map((v) => ({ uuKode: v.pasal.uuKode, uuSingkatan: v.pasal.uu.singkatan, nomor: v.pasal.nomor }));
  return {
    teks: `${p.judul}\n${p.uraian}`,
    pasal,
    buktiElektronikUtama: p.buktiElektronikUtama,
    indikasiAliranDana: p.indikasiAliranDana,
    nilaiKerugian: p.nilaiKerugian,
    pihak: p.pihak.map((x) => ({ peran: x.peran, jenis: x.jenis, usia: x.tanggalLahir ? usiaPada(x.tanggalLahir, p.tempusMulai) : null, korbanKekerasanSeksual: x.korbanKekerasanSeksual, penyelenggaraNegara: x.penyelenggaraNegara })),
  };
}

export type HasilPenempatan = {
  status: "DITEMPATKAN" | "TRIASE" | "USULAN_PELIMPAHAN" | "TETAP";
  unit: Room | null;
  jalur: string | null;
  alasan: string;
  keyakinan: number;
};

const jsonSkor = (h: HasilSkor, versi: number) => ({ versiAturan: versi, keyakinan: h.keyakinan, jenisUtama: h.jenisUtama, pendukung: h.pendukung, perJenis: h.perJenis }) as unknown as Prisma.InputJsonValue;

export async function analisisDanTempatkan(perkaraId: string, pemicu: string, olehId?: string): Promise<HasilPenempatan> {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { kesatuan: true, unit: true, dibuatOleh: { include: { room: true } } } });
  const set = await setAturanBerlaku();
  if (!set) throw new Error("Belum ada aturan penempatan yang berlaku");
  const h = hitungSkor(await dataAnalisis(perkaraId), set.aturan, set);
  const alasan = ringkasAlasan(h);
  const kKode = kesatuanKode(perkara.kesatuan);

  const roomUtama = h.jenisUtama ? await roomUntukJenis(kKode, h.jenisUtama) : null;
  const pendukungRoomIds = (await Promise.all(h.pendukung.map((j) => roomUntukJenis(kKode, j)))).filter((r): r is Room => !!r).map((r) => r.id);
  await db.perkara.update({ where: { id: perkaraId }, data: { analisisTerakhir: jsonSkor(h, set.versi), pendukungRoomIds } });

  const dasar = { perkaraId, setAturanId: set.id, pemicu, keyakinan: h.keyakinan, skor: jsonSkor(h, set.versi), pendukungRoomIds, jenisUtama: h.jenisUtama };
  const audit = (aksi: string, detail: Prisma.InputJsonValue) => catatAudit({ aksi, penggunaId: olehId, objekJenis: "Perkara", objekId: perkaraId, detail });

  // ── Perkara baru atau masih triase ──
  if (!perkara.unitId) {
    const unit = !h.perluTriase && roomUtama ? await pilihUnit(roomUtama) : null;
    const triaseLama = await db.penempatan.findFirst({ where: { perkaraId, status: "TRIASE" }, orderBy: { dibuatPada: "desc" } });
    if (unit) {
      await db.$transaction([
        db.penempatan.updateMany({ where: { perkaraId, status: "TRIASE" }, data: { status: "DIGANTIKAN" } }),
        db.penempatan.create({ data: { ...dasar, status: "OTOMATIS", roomUtamaId: roomUtama!.id, unitId: unit.id, kandidatRoomIds: [], alasan } }),
        db.perkara.update({ where: { id: perkaraId }, data: { unitId: unit.id, statusPenempatan: "DITEMPATKAN", kandidatRoomIds: [] } }),
      ]);
      const jalur = teksJalur(await jalurRoom(unit));
      await audit("PENEMPATAN_OTOMATIS", { unit: jalur, keyakinan: h.keyakinan, alasan });
      return { status: "DITEMPATKAN", unit, jalur, alasan, keyakinan: h.keyakinan };
    }
    // Triase: kandidat = room dari jenis berskor; bila kosong → Tipidum + jenis room pembuat
    let kandidat = (await Promise.all(h.kandidat.map((j) => roomUntukJenis(kKode, j)))).filter((r): r is Room => !!r);
    if (!kandidat.length) {
      const jenisPembuat = perkara.dibuatOleh?.room ? (await konfigurasiUntukRoom(perkara.dibuatOleh.room))?.konfig.kode : undefined;
      kandidat = (await Promise.all(["TIPIDUM", jenisPembuat].filter((j): j is string => !!j).map((j) => roomUntukJenis(kKode, j)))).filter((r): r is Room => !!r);
    }
    const kandidatRoomIds = [...new Set(kandidat.map((r) => r.id))];
    const alasanTriase = !roomUtama && h.jenisUtama ? `${alasan} Tidak ada room ${h.jenisUtama} di ${perkara.kesatuan.nama}.` : !h.perluTriase && !unit ? `${alasan} Tidak ada unit aktif di room tujuan.` : alasan;
    const sama = triaseLama && triaseLama.alasan === alasanTriase && triaseLama.kandidatRoomIds.join() === kandidatRoomIds.join();
    if (!sama) {
      await db.$transaction([
        db.penempatan.updateMany({ where: { perkaraId, status: "TRIASE" }, data: { status: "DIGANTIKAN" } }),
        db.penempatan.create({ data: { ...dasar, status: "TRIASE", roomUtamaId: roomUtama?.id, kandidatRoomIds, alasan: alasanTriase } }),
        db.perkara.update({ where: { id: perkaraId }, data: { statusPenempatan: "TRIASE", kandidatRoomIds } }),
      ]);
      await audit("PENEMPATAN_TRIASE", { kandidat: kandidat.map((r) => r.nama), keyakinan: h.keyakinan, alasan: alasanTriase });
    }
    return { status: "TRIASE", unit: null, jalur: null, alasan: alasanTriase, keyakinan: h.keyakinan };
  }

  // ── Perkara sudah ditempatkan: usulkan pelimpahan bila hasil analisis berubah (RM-10) ──
  const jenisSaatIni = (await konfigurasiUntukRoom(perkara.unit!))?.konfig.kode;
  const usulanTertunda = await db.penempatan.findFirst({ where: { perkaraId, status: "USULAN_PELIMPAHAN" } });
  if (!h.perluTriase && roomUtama && h.jenisUtama !== jenisSaatIni) {
    if (usulanTertunda?.roomUtamaId === roomUtama.id) return { status: "USULAN_PELIMPAHAN", unit: perkara.unit, jalur: null, alasan, keyakinan: h.keyakinan };
    // Jangan usulkan ulang hal yang sama persis yang sudah ditolak atasan
    const pernahDitolak = await db.penempatan.findFirst({ where: { perkaraId, status: "PELIMPAHAN_DITOLAK", roomUtamaId: roomUtama.id, alasan } });
    if (pernahDitolak) return { status: "TETAP", unit: perkara.unit, jalur: null, alasan, keyakinan: h.keyakinan };
    await db.$transaction([
      db.penempatan.updateMany({ where: { perkaraId, status: "USULAN_PELIMPAHAN" }, data: { status: "DIGANTIKAN" } }),
      db.penempatan.create({ data: { ...dasar, status: "USULAN_PELIMPAHAN", roomUtamaId: roomUtama.id, unitAsalId: perkara.unitId, kandidatRoomIds: [roomUtama.id], alasan } }),
    ]);
    await audit("USULAN_PELIMPAHAN", { dari: jenisSaatIni ?? null, ke: h.jenisUtama, ruang: roomUtama.nama, alasan });
    return { status: "USULAN_PELIMPAHAN", unit: perkara.unit, jalur: teksJalur(await jalurRoom(roomUtama)), alasan, keyakinan: h.keyakinan };
  }
  if (usulanTertunda) {
    await db.penempatan.update({ where: { id: usulanTertunda.id }, data: { status: "DIGANTIKAN" } });
    await audit("USULAN_PELIMPAHAN_DIGANTIKAN", { alasan });
  }
  return { status: "TETAP", unit: perkara.unit, jalur: null, alasan, keyakinan: h.keyakinan };
}

// ── Keputusan atasan ──

/** Room yang relevan untuk keputusan pengguna: cakupannya + induk-induknya (Kasubdit di dalam direktorat kandidat). */
async function roomRelevan(p: Pengguna): Promise<{ ids: Set<string>; akar: Room } | null> {
  const c = await cakupan(p);
  if (c.jenis !== "ROOM") return null;
  const induk = await jalurRoom(c.akar);
  return { ids: new Set([...c.roomIds, ...induk.map((r) => r.id)]), akar: c.akar };
}

export async function bolehPutuskanTriase(p: Pengguna, kandidatRoomIds: string[]) {
  if (!punyaHak(p.peran, "PENEMPATAN_ROOM", "S")) return false;
  const r = await roomRelevan(p);
  return !!r && kandidatRoomIds.some((id) => r.ids.has(id));
}

export async function konfirmasiTriase(p: Pengguna, perkaraId: string, roomId: string, catatan: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  const triase = await db.penempatan.findFirst({ where: { perkaraId, status: "TRIASE" }, orderBy: { dibuatPada: "desc" } });
  if (!perkara || perkara.statusPenempatan !== "TRIASE" || !triase) throw new Error("Perkara tidak sedang dalam triase");
  if (!triase.kandidatRoomIds.includes(roomId)) throw new Error("Room harus dipilih dari usulan sistem");
  if (!(await bolehPutuskanTriase(p, [roomId]))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "konfirmasi triase" } });
    throw new Error("Anda tidak berwenang memutuskan room ini");
  }
  const target = await db.room.findUniqueOrThrow({ where: { id: roomId } });
  const r = (await roomRelevan(p))!;
  // Kasubdit di dalam room kandidat → unit dipilih di subditnya sendiri
  const batas = r.akar.kode.startsWith(target.kode + ".") ? r.akar : undefined;
  const unit = await pilihUnit(target, batas);
  if (!unit) throw new Error("Tidak ada unit aktif di room tersebut");
  await db.$transaction([
    db.penempatan.update({
      where: { id: triase.id },
      data: { status: "DIKONFIRMASI", roomUtamaId: target.id, unitId: unit.id, diputuskanOlehId: p.id, diputuskanPada: new Date(), catatanKeputusan: catatan || null },
    }),
    db.perkara.update({ where: { id: perkaraId }, data: { unitId: unit.id, statusPenempatan: "DITEMPATKAN", kandidatRoomIds: [] } }),
  ]);
  const jalur = teksJalur(await jalurRoom(unit));
  await catatAudit({ aksi: "TRIASE_DIKONFIRMASI", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { unit: jalur, catatan } });
  return { unit, jalur };
}

export async function bolehPutuskanPelimpahan(p: Pengguna, unitAsalId: string | null) {
  if (!unitAsalId || !punyaHak(p.peran, "PENEMPATAN_ROOM", "S")) return false;
  const c = await cakupan(p);
  return c.jenis === "ROOM" && c.roomIds.includes(unitAsalId);
}

export async function putuskanPelimpahan(p: Pengguna, penempatanId: string, setuju: boolean, catatan: string) {
  const u = await db.penempatan.findUnique({ where: { id: penempatanId }, include: { perkara: true } });
  if (!u || u.status !== "USULAN_PELIMPAHAN") throw new Error("Usulan tidak ditemukan atau sudah diputuskan");
  if (u.pemicu === "PELIMPAHAN_MANUAL") return putuskanPelimpahanManual(p, penempatanId, setuju, catatan);
  if (u.perkara.unitId !== u.unitAsalId) throw new Error("Perkara sudah berpindah; usulan tidak berlaku");
  if (!(await bolehPutuskanPelimpahan(p, u.unitAsalId))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { aksi: "putuskan pelimpahan" } });
    throw new Error("Anda tidak berwenang memutuskan pelimpahan perkara ini");
  }
  if (!setuju && catatan.trim().length < 10) throw new Error("Alasan penolakan wajib diisi (min. 10 karakter)");
  const keputusan = { diputuskanOlehId: p.id, diputuskanPada: new Date(), catatanKeputusan: catatan || null };
  if (!setuju) {
    await db.penempatan.update({ where: { id: u.id }, data: { status: "PELIMPAHAN_DITOLAK", ...keputusan } });
    await catatAudit({ aksi: "PELIMPAHAN_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { catatan } });
    return null;
  }
  const target = await db.room.findUniqueOrThrow({ where: { id: u.roomUtamaId! } });
  const unit = await pilihUnit(target);
  if (!unit) throw new Error("Tidak ada unit aktif di room tujuan");
  await db.$transaction([
    db.penempatan.update({ where: { id: u.id }, data: { status: "PELIMPAHAN_DISETUJUI", unitId: unit.id, ...keputusan } }),
    db.perkara.update({ where: { id: u.perkaraId }, data: { unitId: unit.id } }),
  ]);
  const jalur = teksJalur(await jalurRoom(unit));
  await catatAudit({ aksi: "PELIMPAHAN_DISETUJUI", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { ke: jalur, catatan } });
  return { unit, jalur };
}

// ───────────── RM-05: pelimpahan antar-room yang diajukan atasan (mis. Tipidum → Tipidsiber, Polda → Bareskrim) ─────────────

/** Penerima: Kasubdit/Direktur yang cakupannya memuat room tujuan. */
export async function bolehTerimaPelimpahan(p: Pengguna, roomTujuanId: string | null) {
  if (!roomTujuanId || (p.peran !== "KASUBDIT" && p.peran !== "DIREKTUR")) return false;
  const c = await cakupan(p);
  if (c.jenis !== "ROOM") return false;
  const tujuan = await db.room.findUnique({ where: { id: roomTujuanId } });
  return !!tujuan && (c.roomIds.includes(tujuan.id) || (await jalurRoom(tujuan)).some((r) => r.id === c.akar.id));
}

/** Usulan oleh Kasubdit/Direktur asal; berlaku setelah diterima atasan room tujuan. Riwayat penempatan & seluruh berkas tetap utuh. */
export async function ajukanPelimpahanManual(p: Pengguna, perkaraId: string, roomTujuanId: string, alasan: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehPutuskanPelimpahan(p, perkara.unitId))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "ajukan pelimpahan" } });
    throw new Error("Pelimpahan diajukan Kasubdit/Direktur room asal");
  }
  if (["P21", "SP3", "SELESAI_RJ"].includes(perkara.status)) throw new Error("Perkara sudah selesai");
  if (alasan.trim().length < 20) throw new Error("Uraikan alasan pelimpahan (min. 20 karakter)");
  const tujuan = await db.room.findUnique({ where: { id: roomTujuanId } });
  if (!tujuan || !tujuan.aktif || tujuan.tingkat === "KESATUAN") throw new Error("Room tujuan tidak valid");
  const asal = await db.room.findUniqueOrThrow({ where: { id: perkara.unitId! } });
  if ((await jalurRoom(asal)).some((r) => r.id === tujuan.id)) throw new Error("Perkara sudah berada di room tujuan");
  if (!(await pilihUnit(tujuan))) throw new Error("Room tujuan tidak memiliki unit aktif");
  if (await db.penempatan.findFirst({ where: { perkaraId, status: "USULAN_PELIMPAHAN" } })) throw new Error("Masih ada usulan pelimpahan yang menunggu keputusan");
  const terakhir = await db.penempatan.findFirstOrThrow({ where: { perkaraId }, orderBy: { dibuatPada: "desc" } });
  const u = await db.penempatan.create({
    data: {
      perkaraId, setAturanId: terakhir.setAturanId, status: "USULAN_PELIMPAHAN", pemicu: "PELIMPAHAN_MANUAL", jenisUtama: tujuan.jenisKode, roomUtamaId: tujuan.id, unitAsalId: perkara.unitId,
      pendukungRoomIds: perkara.pendukungRoomIds, kandidatRoomIds: [tujuan.id], keyakinan: 1, skor: { manual: true, diajukanOleh: p.id }, alasan: `Pelimpahan diajukan ${p.nama}: ${alasan.trim()}`,
    },
  });
  await catatAudit({ aksi: "USULAN_PELIMPAHAN_MANUAL", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { penempatanId: u.id, ke: teksJalur(await jalurRoom(tujuan)), alasan } });
  const penerima = await db.pengguna.findMany({ where: { aktif: true, peran: { in: ["KASUBDIT", "DIREKTUR"] }, roomId: { in: (await jalurRoom(tujuan)).map((r) => r.id) } } });
  const { kirimNotifikasi } = await import("../notifikasi");
  await kirimNotifikasi(penerima.map((x) => x.id), { jenis: "PELIMPAHAN_MASUK", judul: `Usulan pelimpahan perkara ${perkara.nomorLp} ke ${tujuan.nama}`, isi: alasan.trim().slice(0, 200), tautan: "/triase" });
  return u;
}

async function putuskanPelimpahanManual(p: Pengguna, penempatanId: string, setuju: boolean, catatan: string) {
  const u = await db.penempatan.findUniqueOrThrow({ where: { id: penempatanId }, include: { perkara: true } });
  if (u.perkara.unitId !== u.unitAsalId) throw new Error("Perkara sudah berpindah; usulan tidak berlaku");
  if (!(await bolehTerimaPelimpahan(p, u.roomUtamaId))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { aksi: "terima pelimpahan" } });
    throw new Error("Pelimpahan diterima/ditolak oleh Kasubdit/Direktur room tujuan");
  }
  if (!setuju && catatan.trim().length < 10) throw new Error("Alasan penolakan wajib diisi (min. 10 karakter)");
  const keputusan = { diputuskanOlehId: p.id, diputuskanPada: new Date(), catatanKeputusan: catatan || null };
  if (!setuju) {
    await db.penempatan.update({ where: { id: u.id }, data: { status: "PELIMPAHAN_DITOLAK", ...keputusan } });
    await catatAudit({ aksi: "PELIMPAHAN_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { manual: true, catatan } });
    return null;
  }
  const unit = await pilihUnit(await db.room.findUniqueOrThrow({ where: { id: u.roomUtamaId! } }));
  if (!unit) throw new Error("Tidak ada unit aktif di room tujuan");
  const kesatuan = (await jalurRoom(unit))[0];
  const asal = u.perkara.unitId ? teksJalur(await jalurRoom(await db.room.findUniqueOrThrow({ where: { id: u.perkara.unitId } }))) : "-";
  await db.$transaction([
    db.penempatan.update({ where: { id: u.id }, data: { status: "PELIMPAHAN_DISETUJUI", unitId: unit.id, ...keputusan } }),
    db.perkara.update({ where: { id: u.perkaraId }, data: { unitId: unit.id, kesatuanId: kesatuan.id } }),
  ]);
  const jalur = teksJalur(await jalurRoom(unit));
  await catatAudit({ aksi: "PELIMPAHAN_DISETUJUI", penggunaId: p.id, objekJenis: "Perkara", objekId: u.perkaraId, detail: { manual: true, dari: asal, ke: jalur, catatan } });
  return { unit, jalur };
}
