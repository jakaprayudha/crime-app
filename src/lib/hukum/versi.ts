import { db } from "../db";

/** Versi pasal TERBIT yang berlaku pada tanggal tertentu. */
export async function versiPasalBerlaku(pasalId: string, pada = new Date()) {
  return db.pasalVersi.findFirst({
    where: { pasalId, status: "TERBIT", berlakuMulai: { lte: pada } },
    orderBy: [{ berlakuMulai: "desc" }, { versi: "desc" }],
    include: { unsur: { orderBy: { urutan: "asc" } }, pasal: { include: { uu: true } } },
  });
}

export async function kategoriDendaBerlaku(pada = new Date()) {
  return db.setKategoriDenda.findFirst({
    where: { status: "TERBIT", berlakuMulai: { lte: pada } },
    orderBy: [{ berlakuMulai: "desc" }, { versi: "desc" }],
  });
}

export async function setAturanBerlaku(pada = new Date()) {
  return db.setAturanPenempatan.findFirst({
    where: { status: "TERBIT", berlakuMulai: { lte: pada } },
    orderBy: [{ berlakuMulai: "desc" }, { versi: "desc" }],
    include: { aturan: true },
  });
}

/** Pasangan KUHP lama dari pasal KUHP baru (aktif). */
export async function pasanganLama(pasalBaruId: string) {
  return db.pemetaanPasal.findMany({ where: { pasalBaruId, aktif: true }, include: { pasalLama: true } });
}

export const urutanDariNomor = (nomor: string) => Number(nomor.match(/\d+/)?.[0] ?? 0);
