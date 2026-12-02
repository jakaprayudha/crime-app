/** Data pasal untuk formulir perkara (B-01, B-02). Semua angka besar dikirim sebagai string. */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { kategoriDendaBerlaku, versiPasalBerlaku } from "../hukum/versi";
import { lebihRingan, pidanaAlternatif, teksAncaman } from "../hukum/ancaman";
import { TANGGAL_KUHP_BARU, rezimDariTempus } from "../hukum/tanggal";

export type VersiDTO = {
  versiId: string;
  pasalId: string;
  uuKode: string;
  uu: string;
  nomor: string;
  judul: string;
  versi: number;
  ancaman: string;
  unsur: string[];
  alternatif: string[];
  ahliSaran: string[];
};

export type PasalDTO = VersiDTO & {
  /** Hanya untuk perkara PERALIHAN & pasal KUHP baru */
  peralihan: null | {
    lama: VersiDTO | null; // null = tidak ada padanan di KUHP lama
    lebihRingan: "LAMA" | "BARU" | "SAMA" | null;
  };
  peringatan: string | null;
};

type VersiLengkap = NonNullable<Awaited<ReturnType<typeof versiPasalBerlaku>>>;

function keDTO(v: VersiLengkap, nominal: bigint[] | null): VersiDTO {
  return {
    versiId: v.id, pasalId: v.pasalId, uuKode: v.pasal.uuKode, uu: v.pasal.uu.singkatan, nomor: v.pasal.nomor, judul: v.judul, versi: v.versi,
    ancaman: teksAncaman(v, nominal), unsur: v.unsur.map((u) => u.teks), alternatif: pidanaAlternatif(v, v.pasal.uuKode), ahliSaran: v.ahliSaran,
  };
}

/** Versi pasal yang dipakai untuk perkara bertempus `tempus`. KUHP baru selalu versi saat ini (≥ 2 Jan 2026). */
export async function versiUntukTempus(pasalId: string, tempus: Date) {
  const pasal = await db.pasal.findUniqueOrThrow({ where: { id: pasalId }, include: { uu: true } });
  const pada = pasal.uuKode === "KUHP_BARU" ? new Date(Math.max(Date.now(), TANGGAL_KUHP_BARU.getTime())) : tempus;
  return { pasal, versi: await versiPasalBerlaku(pasalId, pada) };
}

export async function pasalUntukPerkara(pasalId: string, tempus: Date): Promise<PasalDTO | null> {
  const { pasal, versi } = await versiUntukTempus(pasalId, tempus);
  if (!versi || pasal.uuKode === "KUHP_LAMA") return null;
  const denda = (await kategoriDendaBerlaku())?.nominal ?? null;
  const dto: PasalDTO = { ...keDTO(versi, denda), peralihan: null, peringatan: null };
  if (pasal.uu.berlakuMulai > tempus && pasal.uu.jenis === "KHUSUS")
    dto.peringatan = `${pasal.uu.singkatan} belum berlaku pada tempus delicti (berlaku ${pasal.uu.berlakuMulai.toLocaleDateString("id-ID")}).`;
  if (rezimDariTempus(tempus) === "PERALIHAN" && pasal.uuKode === "KUHP_BARU") {
    const pemetaan = await db.pemetaanPasal.findFirst({ where: { pasalBaruId: pasalId, aktif: true } });
    const lama = pemetaan ? await versiPasalBerlaku(pemetaan.pasalLamaId, tempus) : null;
    dto.peralihan = { lama: lama ? keDTO(lama, null) : null, lebihRingan: lama ? lebihRingan(lama, versi) : null };
    if (!lama)
      dto.peringatan = "Tidak ada padanan di KUHP lama. Asas legalitas: perbuatan sebelum 2 Januari 2026 hanya dapat dipidana bila juga merupakan tindak pidana menurut KUHP lama. Jelaskan dasar penerapannya.";
  }
  return dto;
}

/** Pencarian pasal untuk formulir: KUHP baru & UU khusus (KUHP lama tampil otomatis sebagai pasangan). */
export async function cariPasal(q: string, tempus: Date, batas = 15): Promise<PasalDTO[]> {
  const kata = q.trim();
  if (kata.length < 2) return [];
  const where: Prisma.PasalWhereInput = {
    uuKode: { not: "KUHP_LAMA" },
    OR: [
      { nomor: { contains: kata, mode: "insensitive" } },
      { uu: { singkatan: { contains: kata, mode: "insensitive" } } },
      { versi: { some: { status: "TERBIT", judul: { contains: kata, mode: "insensitive" } } } },
    ],
  };
  const daftar = await db.pasal.findMany({ where, orderBy: [{ uuKode: "asc" }, { urutan: "asc" }], take: batas });
  return (await Promise.all(daftar.map((p) => pasalUntukPerkara(p.id, tempus)))).filter((x): x is PasalDTO => !!x);
}
