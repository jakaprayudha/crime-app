/**
 * Dasbor (fase 8): RM-06 dasbor per room, R-05 dasbor atasan, US-03/US-06, laporan bulanan per room.
 * Semua angka dihitung dari filter yang SAMA dengan daftar perkara (whereDaftar) → angka dasbor = jumlah di daftar (US-06).
 */
import type { Pengguna, Prisma } from "@prisma/client";
import { db } from "./db";
import { tampilanTerbatas, wherePerkara, jalurRoom, teksJalur } from "./akses";
import { hariWib, sisaHari } from "./rtls/layanan";
import { MIN_ALAT_BUKTI } from "./berkas/matriks";
import { tahananKritis } from "./tahanan/layanan";
import { STATUS_AKTIF as STATUS_AHLI_AKTIF, tenggatAktif } from "./ahli/layanan";

// ───────────── Filter bersama daftar perkara & dasbor ─────────────

export const KATEGORI = ["TRIASE", "PENYIDIKAN", "BERKAS_DIKIRIM", "P19", "P21", "SELESAI_RJ", "SP3"] as const;
export type Kategori = (typeof KATEGORI)[number];
export const LABEL_KATEGORI: Record<Kategori | "AKTIF" | "SEMUA", string> = {
  SEMUA: "Semua perkara", AKTIF: "Perkara aktif", TRIASE: "Antrean triase", PENYIDIKAN: "Penyidikan",
  BERKAS_DIKIRIM: "Berkas dikirim (Tahap I)", P19: "Dikembalikan (P-19)", P21: "Lengkap (P-21)", SELESAI_RJ: "Selesai — RJ", SP3: "Dihentikan (SP3)",
};
/** Status akhir (perkara tidak lagi aktif). */
export const STATUS_SELESAI = ["P21", "SELESAI_RJ", "SP3"];

export type FilterDaftar = { status?: string; unitId?: string };

export async function whereDaftar(p: Pengguna, f: FilterDaftar = {}): Promise<Prisma.PerkaraWhereInput> {
  const dan: Prisma.PerkaraWhereInput[] = [await wherePerkara(p)];
  if (tampilanTerbatas(p)) dan.push({ statusPenempatan: "DITEMPATKAN" });
  if (f.status === "AKTIF") dan.push({ OR: [{ statusPenempatan: "TRIASE" }, { status: { notIn: STATUS_SELESAI } }] });
  else if (f.status === "TRIASE") dan.push({ statusPenempatan: "TRIASE" });
  else if (f.status && (KATEGORI as readonly string[]).includes(f.status)) dan.push({ status: f.status, statusPenempatan: { not: "TRIASE" } });
  if (f.unitId) dan.push({ unitId: f.unitId });
  return { AND: dan };
}

export const kategori = (x: { statusPenempatan: string; status: string }): Kategori =>
  x.statusPenempatan === "TRIASE" ? "TRIASE" : (KATEGORI as readonly string[]).includes(x.status) ? (x.status as Kategori) : "PENYIDIKAN";

// ───────────── RTLS tepat waktu ─────────────

type TindakanRingkas = { status: string; persetujuan: string; tenggat: Date; selesaiPada: Date | null };

/**
 * % RTLS tepat waktu = selesai sampai hari tenggat ÷ (semua yang selesai + yang belum selesai tetapi sudah lewat tenggat).
 * Tindakan terbuka yang belum jatuh tempo belum dinilai. Null bila belum ada yang bisa dinilai.
 */
export function rtlsTepatWaktu(daftar: TindakanRingkas[], kini = new Date()) {
  const aktif = daftar.filter((t) => t.persetujuan === "DISETUJUI");
  const selesai = aktif.filter((t) => t.status === "SELESAI" && t.selesaiPada);
  const tepat = selesai.filter((t) => hariWib(t.selesaiPada!) <= hariWib(t.tenggat)).length;
  const lewatTerbuka = aktif.filter((t) => t.status !== "SELESAI" && sisaHari(t.tenggat, kini) < 0).length;
  const dinilai = selesai.length + lewatTerbuka;
  return { tepat, dinilai, persen: dinilai ? Math.round((tepat / dinilai) * 100) : null };
}

// ───────────── Dasbor ─────────────

export type Risiko = "tinggi" | "sedang" | "rendah";

export async function hitungDasbor(p: Pengguna, kini = new Date()) {
  const perkara = await db.perkara.findMany({
    where: await whereDaftar(p),
    select: { id: true, nomorLp: true, judul: true, status: true, statusPenempatan: true, unitId: true, targetP21: true, unit: true },
    orderBy: { dibuatPada: "desc" },
  });
  const ids = perkara.map((x) => x.id);
  const [tindakan, pasal, bukti, pengiriman, p19, tahanan] = await Promise.all([
    db.tindakanRtls.findMany({ where: { perkaraId: { in: ids } }, select: { id: true, nomor: true, perkaraId: true, tindakan: true, status: true, persetujuan: true, tenggat: true, selesaiPada: true, pjId: true, dibuatOlehId: true, pj: { select: { nama: true } } } }),
    db.perkaraPasal.findMany({ where: { perkaraId: { in: ids } }, select: { perkaraId: true, pasalVersi: { select: { unsur: { select: { id: true } } } } } }),
    db.buktiUnsur.findMany({ where: { perkaraId: { in: ids }, dokumen: { status: "AKTIF" } }, select: { perkaraId: true, unsurId: true, dokumenId: true } }),
    db.pengirimanBerkas.groupBy({ by: ["perkaraId"], where: { perkaraId: { in: ids } }, _count: true }),
    db.p19.groupBy({ by: ["perkaraId"], where: { perkaraId: { in: ids } }, _count: true }),
    tahananKritis(ids, kini),
  ]);
  const ahli = await db.permintaanAhli.findMany({ where: { perkaraId: { in: ids }, status: { in: STATUS_AHLI_AKTIF } } });

  const progres = perkara.map((x) => {
    const unsur = pasal.filter((ps) => ps.perkaraId === x.id).flatMap((ps) => ps.pasalVersi.unsur.map((u) => u.id));
    const terbukti = unsur.filter((u) => new Set(bukti.filter((b) => b.perkaraId === x.id && b.unsurId === u).map((b) => b.dokumenId)).size >= MIN_ALAT_BUKTI).length;
    const t = tindakan.filter((y) => y.perkaraId === x.id);
    const aktif = t.filter((y) => y.persetujuan === "DISETUJUI");
    const terbuka = aktif.filter((y) => y.status !== "SELESAI");
    const lewat = terbuka.filter((y) => sisaHari(y.tenggat, kini) < 0).length;
    const dekat = terbuka.filter((y) => { const s = sisaHari(y.tenggat, kini); return s >= 0 && s <= 3; }).length;
    const sisaTarget = x.targetP21 && !STATUS_SELESAI.includes(x.status) ? sisaHari(x.targetP21, kini) : null;
    const th = tahanan.filter((y) => y.perkaraId === x.id);
    const thHabis = th.filter((y) => y.habis).length;
    const thDekat = th.filter((y) => !y.habis && y.sisaHari <= 7);
    const alasan: string[] = [];
    if (thHabis) alasan.push(`${thHabis} tahanan harus dibebaskan demi hukum`);
    for (const y of thDekat) alasan.push(`masa tahanan T-${y.nomor} ${y.sisaHari === 0 ? "berakhir hari ini" : `H-${y.sisaHari}`}`);
    if (lewat) alasan.push(`${lewat} tindakan lewat tenggat`);
    if (sisaTarget !== null && sisaTarget < 0) alasan.push("target P-21 terlampaui");
    if (dekat) alasan.push(`${dekat} tindakan ≤ H-3`);
    if (sisaTarget !== null && sisaTarget >= 0 && sisaTarget <= 14) alasan.push(`target P-21 ${sisaTarget} hari lagi`);
    const risiko: Risiko = lewat || thHabis || thDekat.some((y) => y.sisaHari <= 3) || (sisaTarget !== null && sisaTarget < 0) ? "tinggi" : alasan.length ? "sedang" : "rendah";
    return {
      ...x, kategori: kategori(x),
      unsurTotal: unsur.length, unsurTerbukti: terbukti, persenUnsur: unsur.length ? Math.round((terbukti / unsur.length) * 100) : 0,
      rtlsAktif: aktif.length, rtlsSelesai: aktif.length - terbuka.length, persenRtls: aktif.length ? Math.round(((aktif.length - terbuka.length) / aktif.length) * 100) : null,
      menunggu: t.filter((y) => y.persetujuan === "MENUNGGU").length, lewat, dekat, sisaTarget, risiko, alasan,
    };
  });

  const jumlah = Object.fromEntries(KATEGORI.map((k) => [k, progres.filter((x) => x.kategori === k).length])) as Record<Kategori, number>;
  const aktif = progres.filter((x) => x.kategori === "TRIASE" || !STATUS_SELESAI.includes(x.status)).length;
  const dikirim = pengiriman.length;
  const totalP19 = p19.reduce((n, x) => n + x._count, 0);

  // Per unit (room) — jumlahnya selalu sama dengan total
  const unitIds = [...new Set(perkara.map((x) => x.unitId).filter((u): u is string => !!u))];
  const namaUnit = new Map(await Promise.all(perkara.filter((x) => x.unit).filter((x, i, a) => a.findIndex((y) => y.unitId === x.unitId) === i).map(async (x) => [x.unitId!, teksJalur((await jalurRoom(x.unit!)).slice(1))] as const)));
  const perUnit = [...unitIds.map((u) => ({ unitId: u as string | null, nama: namaUnit.get(u) ?? u })), ...(jumlah.TRIASE ? [{ unitId: null, nama: "Antrean triase (belum ber-unit)" }] : [])].map(({ unitId, nama }) => {
    const pk = progres.filter((x) => (unitId ? x.unitId === unitId && x.kategori !== "TRIASE" : x.kategori === "TRIASE"));
    const pid = new Set(pk.map((x) => x.id));
    const tw = rtlsTepatWaktu(tindakan.filter((t) => pid.has(t.perkaraId)), kini);
    const kirim = pengiriman.filter((x) => pid.has(x.perkaraId)).length;
    const jp19 = p19.filter((x) => pid.has(x.perkaraId)).reduce((n, x) => n + x._count, 0);
    return {
      unitId, nama, total: pk.length, aktif: pk.filter((x) => x.kategori === "TRIASE" || !STATUS_SELESAI.includes(x.status)).length,
      p21: pk.filter((x) => x.kategori === "P21").length, tepatWaktu: tw.persen, rataP19: kirim ? jp19 / kirim : null, risikoTinggi: pk.filter((x) => x.risiko === "tinggi").length,
    };
  }).sort((a, b) => (a.unitId === null ? 1 : b.unitId === null ? -1 : a.nama.localeCompare(b.nama)));

  // US-03: tindakan yang lewat atau ≤ H-3 tenggat
  const nomorLp = new Map(perkara.map((x) => [x.id, x.nomorLp]));
  const perhatian = tindakan
    .filter((t) => t.persetujuan === "DISETUJUI" && t.status !== "SELESAI" && sisaHari(t.tenggat, kini) <= 3)
    .map((t) => ({ ...t, nomorLp: nomorLp.get(t.perkaraId)!, sisa: sisaHari(t.tenggat, kini) }))
    .sort((a, b) => a.sisa - b.sisa);

  return {
    total: perkara.length, aktif, jumlah, progres, perUnit, perhatian,
    tepatWaktu: rtlsTepatWaktu(tindakan, kini),
    ahli: { tertunda: ahli.length, lewat: ahli.filter((a) => { const t = tenggatAktif(a); return !!t?.[1] && sisaHari(t[1], kini) < 0; }).length },
    tahanan: { aktif: tahanan.filter((t) => !t.habis).length, dekat: tahanan.filter((t) => !t.habis && t.sisaHari <= 7).length, harusBebas: tahanan.filter((t) => t.habis).length },
    rataP19: dikirim ? totalP19 / dikirim : null, dikirim, totalP19,
    menungguPersetujuan: tindakan.filter((t) => t.persetujuan === "MENUNGGU" && t.dibuatOlehId !== p.id).length,
    tugasSaya: tindakan.filter((t) => t.pjId === p.id && t.persetujuan === "DISETUJUI" && t.status !== "SELESAI").map((t) => ({ ...t, nomorLp: nomorLp.get(t.perkaraId)!, sisa: sisaHari(t.tenggat, kini) })).sort((a, b) => a.sisa - b.sisa),
  };
}

// ───────────── Laporan bulanan per room ─────────────

/** Batas bulan (WIB): [awal, akhir) */
export function batasBulan(bulan: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) throw new Error("Bulan tidak valid (format YYYY-MM)");
  const [y, m] = bulan.split("-").map(Number);
  const awal = new Date(`${bulan}-01T00:00:00+07:00`);
  const akhir = new Date(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01T00:00:00+07:00`);
  return { awal, akhir };
}

export const bulanIni = (kini = new Date()) => new Date(kini.getTime() + 7 * 3600_000).toISOString().slice(0, 7);

/**
 * Masuk = tanggal LP di bulan itu. Selesai = P-21 tercatat / SP3 / RJ final di bulan itu.
 * Tunggakan = LP sampai akhir bulan yang belum selesai pada akhir bulan. Waktu penyelesaian = tanggal LP → tanggal P-21 (hari).
 */
export async function laporanBulanan(p: Pengguna, bulan: string) {
  const { awal, akhir } = batasBulan(bulan);
  const perkara = await db.perkara.findMany({ where: await whereDaftar(p), select: { id: true, tanggalLp: true, unitId: true, statusPenempatan: true, unit: true } });
  const p21 = await db.pengirimanBerkas.findMany({ where: { perkaraId: { in: perkara.map((x) => x.id) }, hasil: "P21" }, select: { perkaraId: true, tanggalHasil: true } });
  const tutup = await db.penutupan.findMany({ where: { perkaraId: { in: perkara.map((x) => x.id) }, status: "FINAL" }, select: { perkaraId: true, finalPada: true, jenis: true } });
  const tglSelesai = new Map<string, Date>([...p21.map((x) => [x.perkaraId, x.tanggalHasil!] as const), ...tutup.map((x) => [x.perkaraId, x.finalPada!] as const)]);
  const jenisSelesai = new Map<string, string>([...p21.map((x) => [x.perkaraId, "P21"] as const), ...tutup.map((x) => [x.perkaraId, x.jenis] as const)]);
  const kelompok = new Map<string, { nama: string; ids: typeof perkara }>();
  for (const x of perkara) {
    const k = x.statusPenempatan === "TRIASE" || !x.unit ? "—" : x.unitId!;
    if (!kelompok.has(k)) kelompok.set(k, { nama: k === "—" ? "Antrean triase" : teksJalur((await jalurRoom(x.unit!)).slice(1)), ids: [] });
    kelompok.get(k)!.ids.push(x);
  }
  const hitung = (daftar: typeof perkara) => {
    const masuk = daftar.filter((x) => x.tanggalLp >= awal && x.tanggalLp < akhir).length;
    const selesaiBulanIni = daftar.filter((x) => { const s = tglSelesai.get(x.id); return s && s >= awal && s < akhir; });
    const tunggakan = daftar.filter((x) => x.tanggalLp < akhir && !((tglSelesai.get(x.id)?.getTime() ?? Infinity) < akhir.getTime())).length;
    const durasi = selesaiBulanIni.map((x) => hariWib(tglSelesai.get(x.id)!) - hariWib(x.tanggalLp));
    const jml = (j: string) => selesaiBulanIni.filter((x) => jenisSelesai.get(x.id) === j).length;
    return { masuk, selesaiP21: jml("P21"), selesaiSp3: jml("SP3"), selesaiRj: jml("RJ"), tunggakan, rataHari: durasi.length ? Math.round((durasi.reduce((a, b) => a + b, 0) / durasi.length) * 10) / 10 : null };
  };
  const baris = [...kelompok.entries()].map(([k, v]) => ({ unitId: k === "—" ? null : k, nama: v.nama, ...hitung(v.ids) })).sort((a, b) => (a.unitId === null ? 1 : b.unitId === null ? -1 : a.nama.localeCompare(b.nama)));
  return { bulan, baris, total: { nama: "Total", ...hitung(perkara) } };
}

export function laporanCsv(l: Awaited<ReturnType<typeof laporanBulanan>>) {
  const sel = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const kepala = ["Room", "Perkara masuk", "Selesai P-21", "Selesai SP3", "Selesai RJ", "Tunggakan akhir bulan", "Rata-rata waktu penyelesaian (hari)"];
  return "﻿" + [kepala, ...[...l.baris, l.total].map((b) => [b.nama, b.masuk, b.selesaiP21, b.selesaiSp3, b.selesaiRj, b.tunggakan, b.rataHari ?? "-"])].map((r) => r.map(sel).join(",")).join("\r\n");
}
