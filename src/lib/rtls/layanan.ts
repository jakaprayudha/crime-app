/**
 * RTLS — Rencana Tindak Lanjut Sidik (fase 7).
 * - Goal perkara (target P-21) → goal per unsur (matriks B-03) → tindakan RTLS.
 * - R-02: tindakan aktif setelah disetujui atasan (bukan pembuatnya); perubahan tenggat wajib beralasan & tercatat.
 * - R-03: "Selesai" hanya bila ada dokumen bukti aktif yang ditautkan.
 * - R-04: peringatan H-7, H-3, H-1 dan lewat tenggat ke PJ dan atasannya (notifikasi dalam aplikasi).
 */
import { z } from "zod";
import type { Pengguna, Perkara, Prisma, StatusRtls } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { fmtTanggal } from "../hukum/tanggal";
import { atasanDari, kirimNotifikasi } from "../notifikasi";
import { unsurDiterapkan } from "../berkas/matriks";

export class GalatRtls extends Error {}

export const LABEL_SUMBER = { MATRIKS_UNSUR: "Kekosongan matriks unsur", KONTRADIKSI_KRONOLOGIS: "Kontradiksi kronologis", P19: "Petunjuk P-19", GELAR: "Arahan gelar perkara", LAINNYA: "Lainnya" } as const;
export const LABEL_STATUS: Record<StatusRtls, string> = { BELUM_MULAI: "Belum mulai", BERJALAN: "Berjalan", TERHAMBAT: "Terhambat", SELESAI: "Selesai" };
export const PERAN_PENYETUJU = ["KANIT", "KASUBDIT", "DIREKTUR"] as const;
/** Tenggat standar pemenuhan petunjuk P-19 (hari). KUHAP lama: 14 hari; angka KUHAP baru menunggu konfirmasi tim hukum. */
export const HARI_PEMENUHAN_P19 = Number(process.env.HARI_PEMENUHAN_P19 ?? 14);

// ───────────── Tanggal (hari kalender WIB) ─────────────

export const hariWib = (d: Date) => Math.floor((d.getTime() + 7 * 3600_000) / 86_400_000);
export const sisaHari = (tenggat: Date, kini = new Date()) => hariWib(tenggat) - hariWib(kini);
export const tanggalWib = (s: string) => new Date(s + "T00:00:00+07:00");
export const isoTanggal = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
export const tambahHari = (d: Date, n: number) => tanggalWib(isoTanggal(new Date(d.getTime() + n * 86_400_000)));

const tanggal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid").transform(tanggalWib);

// ───────────── Hak ─────────────

async function ambilPerkara(perkaraId: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara) throw new GalatRtls("Perkara tidak ditemukan");
  return perkara;
}

async function wajibUbah(p: Pengguna, perkara: Perkara, aksi: string) {
  if (!(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkara.id, detail: { aksi } });
    throw new GalatRtls("Anda tidak berwenang mengubah RTLS perkara ini");
  }
}

/** Penyetuju: Kanit/Kasubdit/Direktur yang perkaranya dalam cakupan room-nya. */
export async function bolehSetujui(p: Pengguna, perkaraId: string) {
  if (!(PERAN_PENYETUJU as readonly string[]).includes(p.peran)) return false;
  return !!(await db.perkara.findFirst({ where: { AND: [{ id: perkaraId }, await wherePerkara(p)] }, select: { id: true } }));
}

const tautan = (perkaraId: string) => `/perkara/${perkaraId}/rtls`;

// ───────────── Goal perkara ─────────────

export async function aturTargetP21(p: Pengguna, perkaraId: string, tanggalStr: string, alasan: string) {
  const perkara = await ambilPerkara(perkaraId);
  if (!(await bolehUbahPerkara(p, perkara)) && !(await bolehSetujui(p, perkaraId))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "goal perkara" } });
    throw new GalatRtls("Anda tidak berwenang mengubah goal perkara ini");
  }
  const r = tanggal.safeParse(tanggalStr);
  if (!r.success) throw new GalatRtls("Tanggal target P-21 tidak valid");
  if (sisaHari(r.data) < 0) throw new GalatRtls("Target P-21 tidak boleh di masa lalu");
  if (perkara.targetP21 && alasan.trim().length < 10) throw new GalatRtls("Perubahan goal perkara wajib disertai alasan (min. 10 karakter)");
  await db.perkara.update({ where: { id: perkaraId }, data: { targetP21: r.data } });
  await catatAudit({ aksi: "GOAL_PERKARA_DIATUR", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { dari: perkara.targetP21?.toISOString() ?? null, ke: r.data.toISOString(), alasan: alasan.trim() || null } });
  const melewati = await db.tindakanRtls.count({ where: { perkaraId, status: { not: "SELESAI" }, persetujuan: { not: "DITOLAK" }, tenggat: { gt: r.data } } });
  return { melewati };
}

// ───────────── Tindakan ─────────────

const skemaTindakan = z.object({
  tindakan: z.string().trim().min(10, "Uraikan tindakan (min. 10 karakter)").max(1000),
  sumber: z.enum(["MATRIKS_UNSUR", "KONTRADIKSI_KRONOLOGIS", "P19", "GELAR", "LAINNYA"]),
  unsurIds: z.array(z.string()).default([]),
  pjId: z.string().min(1, "Pilih penanggung jawab"),
  tenggat: tanggal,
});

async function validasiTindakan(perkara: Perkara, input: unknown) {
  const r = skemaTindakan.safeParse(input);
  if (!r.success) throw new GalatRtls(r.error.issues[0].message);
  const t = r.data;
  if (t.sumber === "P19") throw new GalatRtls("Tindakan P-19 dibuat dari pencatatan P-19");
  const pj = await db.pengguna.findFirst({ where: { id: t.pjId, aktif: true, roomId: perkara.unitId ?? "-", peran: { in: ["PENYIDIK", "KANIT"] } } });
  if (!pj) throw new GalatRtls("Penanggung jawab harus penyidik/Kanit aktif di unit pemilik perkara");
  const sah = new Set((await unsurDiterapkan(perkara.id)).flatMap((g) => g.unsur.map((u) => u.id)));
  if (t.unsurIds.some((id) => !sah.has(id))) throw new GalatRtls("Unsur target harus berasal dari pasal yang diterapkan");
  periksaTenggat(perkara, t.tenggat);
  return t;
}

function periksaTenggat(perkara: Perkara, tenggat: Date) {
  if (sisaHari(tenggat) < 0) throw new GalatRtls("Tenggat tidak boleh di masa lalu");
  if (perkara.targetP21 && hariWib(tenggat) > hariWib(perkara.targetP21))
    throw new GalatRtls(`Tenggat melewati goal perkara (target P-21 ${fmtTanggal(perkara.targetP21)})`);
}

async function nomorBerikut(tx: Prisma.TransactionClient, perkaraId: string) {
  const a = await tx.tindakanRtls.aggregate({ where: { perkaraId }, _max: { nomor: true } });
  return (a._max.nomor ?? 0) + 1;
}

async function mintaPersetujuan(p: Pengguna, perkaraId: string, nomor: number[], nomorLp: string) {
  const atasan = await atasanDari(p);
  await kirimNotifikasi(atasan.map((a) => a.id), {
    jenis: "RTLS_PERSETUJUAN", judul: `RTLS menunggu persetujuan — ${nomorLp}`,
    isi: `${nomor.length > 1 ? `Tindakan #${nomor.join(", #")}` : `Tindakan #${nomor[0]}`} diajukan oleh ${p.nama}.`, tautan: tautan(perkaraId),
  });
}

export async function buatTindakan(p: Pengguna, perkaraId: string, input: unknown) {
  const perkara = await ambilPerkara(perkaraId);
  await wajibUbah(p, perkara, "buat RTLS");
  const t = await validasiTindakan(perkara, input);
  const tindakan = await db.$transaction(async (tx) =>
    tx.tindakanRtls.create({
      data: {
        perkaraId, nomor: await nomorBerikut(tx, perkaraId), tindakan: t.tindakan, sumber: t.sumber, pjId: t.pjId, tenggat: t.tenggat, dibuatOlehId: p.id,
        unsur: { create: [...new Set(t.unsurIds)].map((unsurId) => ({ unsurId })) },
      },
    }),
  );
  await catatAudit({ aksi: "RTLS_DIBUAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { tindakanId: tindakan.id, nomor: tindakan.nomor, sumber: t.sumber, pjId: t.pjId, tenggat: t.tenggat.toISOString() } });
  await mintaPersetujuan(p, perkaraId, [tindakan.nomor], perkara.nomorLp);
  if (t.pjId !== p.id) await kirimNotifikasi([t.pjId], { jenis: "RTLS_PJ", judul: `Anda PJ tindakan RTLS #${tindakan.nomor} — ${perkara.nomorLp}`, isi: `Tenggat ${fmtTanggal(t.tenggat)}. Aktif setelah disetujui atasan.`, tautan: tautan(perkaraId) });
  return tindakan;
}

async function ambilTindakan(id: string) {
  const t = await db.tindakanRtls.findUnique({ where: { id }, include: { perkara: true, bukti: { include: { dokumen: true } } } });
  if (!t) throw new GalatRtls("Tindakan RTLS tidak ditemukan");
  return t;
}

/** Ubah isi tindakan: hanya selama belum disetujui (MENUNGGU) atau setelah ditolak → diajukan ulang. */
export async function ubahTindakan(p: Pengguna, id: string, input: unknown) {
  const lama = await ambilTindakan(id);
  await wajibUbah(p, lama.perkara, "ubah RTLS");
  if (lama.persetujuan === "DISETUJUI") throw new GalatRtls("Tindakan yang sudah disetujui tidak dapat diubah isinya; ubah status atau tenggatnya");
  if (lama.sumber === "P19") throw new GalatRtls("Tindakan P-19 mengikuti petunjuk Jaksa; isinya tidak dapat diubah");
  const t = await validasiTindakan(lama.perkara, input);
  await db.$transaction([
    db.tindakanUnsur.deleteMany({ where: { tindakanId: id } }),
    db.tindakanRtls.update({
      where: { id },
      data: { tindakan: t.tindakan, sumber: t.sumber, pjId: t.pjId, tenggat: t.tenggat, persetujuan: "MENUNGGU", diputuskanOlehId: null, diputuskanPada: null, unsur: { create: [...new Set(t.unsurIds)].map((unsurId) => ({ unsurId })) } },
    }),
  ]);
  await catatAudit({ aksi: "RTLS_DIUBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: lama.perkaraId, detail: { tindakanId: id, nomor: lama.nomor, sebelum: { tindakan: lama.tindakan, pjId: lama.pjId, tenggat: lama.tenggat.toISOString(), persetujuan: lama.persetujuan }, sesudah: { tindakan: t.tindakan, pjId: t.pjId, tenggat: t.tenggat.toISOString() } } });
  await mintaPersetujuan(p, lama.perkaraId, [lama.nomor], lama.perkara.nomorLp);
}

/** R-02: persetujuan atasan. Pembuat tidak boleh menyetujui tindakannya sendiri. */
export async function putuskanTindakan(p: Pengguna, ids: string[], setuju: boolean, catatan: string) {
  if (!ids.length) throw new GalatRtls("Pilih tindakan yang diputuskan");
  const daftar = await db.tindakanRtls.findMany({ where: { id: { in: ids } }, include: { perkara: true } });
  if (daftar.length !== ids.length) throw new GalatRtls("Tindakan RTLS tidak ditemukan");
  if (!setuju && catatan.trim().length < 10) throw new GalatRtls("Alasan penolakan wajib diisi (min. 10 karakter)");
  for (const t of daftar) {
    if (!(await bolehSetujui(p, t.perkaraId))) {
      await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { aksi: "setujui RTLS", tindakanId: t.id } });
      throw new GalatRtls("Anda tidak berwenang menyetujui RTLS perkara ini");
    }
    if (t.dibuatOlehId === p.id) throw new GalatRtls(`Tindakan #${t.nomor} Anda ajukan sendiri — persetujuan oleh atasan lain`);
    if (t.persetujuan !== "MENUNGGU") throw new GalatRtls(`Tindakan #${t.nomor} tidak sedang menunggu persetujuan`);
  }
  const kini = new Date();
  const r = await db.tindakanRtls.updateMany({
    where: { id: { in: ids }, persetujuan: "MENUNGGU" },
    data: { persetujuan: setuju ? "DISETUJUI" : "DITOLAK", diputuskanOlehId: p.id, diputuskanPada: kini, catatanPersetujuan: catatan.trim() || null },
  });
  if (r.count !== ids.length) throw new GalatRtls("Sebagian tindakan sudah diputuskan pengguna lain — muat ulang halaman");
  for (const t of daftar) {
    await catatAudit({ aksi: setuju ? "RTLS_DISETUJUI" : "RTLS_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId: t.id, nomor: t.nomor, catatan: catatan.trim() || null } });
    await kirimNotifikasi([t.dibuatOlehId, t.pjId], {
      jenis: setuju ? "RTLS_DISETUJUI" : "RTLS_DITOLAK", judul: `RTLS #${t.nomor} ${setuju ? "disetujui" : "ditolak"} — ${t.perkara.nomorLp}`,
      isi: setuju ? `Tindakan aktif. Tenggat ${fmtTanggal(t.tenggat)}.` : "Perbaiki dan ajukan ulang. Lihat alasan penolakan di halaman RTLS.", tautan: tautan(t.perkaraId),
    });
  }
}

/** Ubah status (hanya tindakan aktif). R-03: Selesai wajib punya dokumen bukti aktif. */
export async function ubahStatus(p: Pengguna, id: string, status: StatusRtls, catatan: string) {
  const t = await ambilTindakan(id);
  await wajibUbah(p, t.perkara, "ubah status RTLS");
  if (t.persetujuan !== "DISETUJUI") throw new GalatRtls("RTLS belum aktif — menunggu persetujuan atasan");
  if (!(status in LABEL_STATUS)) throw new GalatRtls("Status tidak dikenal");
  if (status === t.status) return;
  const buktiAktif = t.bukti.filter((b) => b.dokumen.status === "AKTIF").length;
  if (status === "SELESAI" && !buktiAktif) throw new GalatRtls("Tindakan hanya bisa Selesai bila dokumen bukti diunggah dan ditautkan");
  if (status === "TERHAMBAT" && catatan.trim().length < 10) throw new GalatRtls("Jelaskan hambatannya (min. 10 karakter)");
  await db.tindakanRtls.update({ where: { id }, data: { status, catatanStatus: catatan.trim() || null, selesaiPada: status === "SELESAI" ? new Date() : null } });
  await catatAudit({ aksi: "RTLS_STATUS", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId: id, nomor: t.nomor, dari: t.status, ke: status, catatan: catatan.trim() || null, bukti: buktiAktif } });
  if (status === "TERHAMBAT" || status === "SELESAI") {
    const pj = await db.pengguna.findUniqueOrThrow({ where: { id: t.pjId } });
    await kirimNotifikasi((await atasanDari(pj)).map((a) => a.id), {
      jenis: `RTLS_${status}`, judul: `RTLS #${t.nomor} ${status === "SELESAI" ? "selesai" : "terhambat"} — ${t.perkara.nomorLp}`,
      isi: status === "SELESAI" ? `Diselesaikan dengan ${buktiAktif} dokumen bukti.` : "Penanggung jawab melaporkan hambatan.", tautan: tautan(t.perkaraId),
    });
  }
}

/** R-02: perubahan tenggat tindakan aktif wajib beralasan, dicatat di riwayat & log audit, diberitahukan ke PJ & atasan. */
export async function ubahTenggat(p: Pengguna, id: string, tenggatStr: string, alasan: string) {
  const t = await ambilTindakan(id);
  if (!(await bolehUbahPerkara(p, t.perkara)) && !(await bolehSetujui(p, t.perkaraId))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { aksi: "ubah tenggat RTLS" } });
    throw new GalatRtls("Anda tidak berwenang mengubah tenggat RTLS ini");
  }
  if (t.persetujuan !== "DISETUJUI") throw new GalatRtls("Tenggat tindakan yang belum disetujui diubah lewat formulir tindakan");
  if (t.status === "SELESAI") throw new GalatRtls("Tindakan sudah selesai");
  const r = tanggal.safeParse(tenggatStr);
  if (!r.success) throw new GalatRtls("Tenggat tidak valid");
  if (hariWib(r.data) === hariWib(t.tenggat)) throw new GalatRtls("Tenggat tidak berubah");
  if (alasan.trim().length < 10) throw new GalatRtls("Perubahan tenggat wajib disertai alasan (min. 10 karakter)");
  periksaTenggat(t.perkara, r.data);
  await db.$transaction([
    db.riwayatTenggatRtls.create({ data: { tindakanId: id, dari: t.tenggat, ke: r.data, alasan: alasan.trim(), olehId: p.id } }),
    db.tindakanRtls.update({ where: { id }, data: { tenggat: r.data } }),
  ]);
  await catatAudit({ aksi: "RTLS_TENGGAT_DIUBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId: id, nomor: t.nomor, dari: t.tenggat.toISOString(), ke: r.data.toISOString(), alasan: alasan.trim() } });
  const pj = await db.pengguna.findUniqueOrThrow({ where: { id: t.pjId } });
  await kirimNotifikasi([pj.id, ...(await atasanDari(pj)).map((a) => a.id)].filter((x) => x !== p.id), {
    jenis: "RTLS_TENGGAT", judul: `Tenggat RTLS #${t.nomor} diubah — ${t.perkara.nomorLp}`,
    isi: `${fmtTanggal(t.tenggat)} → ${fmtTanggal(r.data)} oleh ${p.nama}.`, tautan: tautan(t.perkaraId),
  });
}

export async function tautkanBuktiTindakan(p: Pengguna, id: string, dokumenId: string) {
  const t = await ambilTindakan(id);
  await wajibUbah(p, t.perkara, "tautkan bukti RTLS");
  const dok = await db.dokumen.findFirst({ where: { id: dokumenId, perkaraId: t.perkaraId, status: "AKTIF" } });
  if (!dok) throw new GalatRtls("Bukti harus dokumen aktif di berkas perkara ini");
  await db.buktiTindakan.upsert({ where: { tindakanId_dokumenId: { tindakanId: id, dokumenId } }, update: {}, create: { tindakanId: id, dokumenId, olehId: p.id } });
  await catatAudit({ aksi: "RTLS_BUKTI_DITAUTKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId: id, nomor: t.nomor, dokumenId } });
}

export async function lepasBuktiTindakan(p: Pengguna, id: string, dokumenId: string) {
  const t = await ambilTindakan(id);
  await wajibUbah(p, t.perkara, "lepas bukti RTLS");
  await db.buktiTindakan.deleteMany({ where: { tindakanId: id, dokumenId } });
  await catatAudit({ aksi: "RTLS_BUKTI_DILEPAS", penggunaId: p.id, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId: id, nomor: t.nomor, dokumenId } });
  await bukaKembaliTanpaBukti(id, p.id, "Dokumen bukti dilepas");
}

/** Tindakan Selesai yang tidak lagi punya dokumen bukti aktif dibuka kembali (R-03 tetap terjaga). */
async function bukaKembaliTanpaBukti(tindakanId: string, olehId: string | undefined, alasan: string) {
  const t = await db.tindakanRtls.findUnique({ where: { id: tindakanId }, include: { perkara: true, bukti: { include: { dokumen: true } } } });
  if (!t || t.status !== "SELESAI" || t.bukti.some((b) => b.dokumen.status === "AKTIF")) return;
  await db.tindakanRtls.update({ where: { id: tindakanId }, data: { status: "BERJALAN", selesaiPada: null, catatanStatus: alasan } });
  await catatAudit({ aksi: "RTLS_DIBUKA_KEMBALI", penggunaId: olehId, objekJenis: "Perkara", objekId: t.perkaraId, detail: { tindakanId, nomor: t.nomor, alasan } });
  await kirimNotifikasi([t.pjId], { jenis: "RTLS_DIBUKA_KEMBALI", judul: `RTLS #${t.nomor} dibuka kembali — ${t.perkara.nomorLp}`, isi: `${alasan}; tautkan dokumen bukti lain.`, tautan: tautan(t.perkaraId) });
}

/** Dipanggil saat dokumen dihapus. */
export async function dokumenBuktiDihapus(dokumenId: string, olehId?: string) {
  const b = await db.buktiTindakan.findMany({ where: { dokumenId }, select: { tindakanId: true } });
  for (const x of b) await bukaKembaliTanpaBukti(x.tindakanId, olehId, "Dokumen bukti dihapus dari berkas");
}

// ───────────── Tampilan ─────────────

export async function daftarTindakan(perkaraId: string) {
  return db.tindakanRtls.findMany({
    where: { perkaraId },
    include: {
      pj: { select: { id: true, nama: true, pangkat: true } },
      unsur: { include: { unsur: true } },
      bukti: { include: { dokumen: true } },
      riwayatTenggat: { orderBy: { waktu: "asc" } },
      petunjukP19: { include: { p19: true } },
    },
    orderBy: [{ nomor: "asc" }],
  });
}

/** Ringkasan progres: % RTLS selesai, tindakan lewat tenggat / H-3. */
export function ringkasRtls(daftar: { status: StatusRtls; persetujuan: string; tenggat: Date }[], kini = new Date()) {
  const aktif = daftar.filter((t) => t.persetujuan === "DISETUJUI");
  const selesai = aktif.filter((t) => t.status === "SELESAI").length;
  const terbuka = aktif.filter((t) => t.status !== "SELESAI");
  return {
    total: aktif.length, selesai, persen: aktif.length ? Math.round((selesai / aktif.length) * 100) : 0,
    lewat: terbuka.filter((t) => sisaHari(t.tenggat, kini) < 0).length,
    dekat: terbuka.filter((t) => { const s = sisaHari(t.tenggat, kini); return s >= 0 && s <= 3; }).length,
    menunggu: daftar.filter((t) => t.persetujuan === "MENUNGGU").length,
  };
}

// ───────────── R-04: peringatan tenggat ─────────────

const AMBANG = [1, 3, 7] as const;

/** Pindai tindakan aktif; kirim H-7/H-3/H-1/lewat tenggat sekali per ambang per tenggat. Aman dijalankan berulang. */
export async function pindaiTenggat(kini = new Date()) {
  const batas = new Date(kini.getTime() + 8 * 86_400_000);
  const daftar = await db.tindakanRtls.findMany({
    where: { persetujuan: "DISETUJUI", status: { not: "SELESAI" }, tenggat: { lte: batas } },
    include: { perkara: { select: { nomorLp: true } }, pj: true },
  });
  let terkirim = 0;
  for (const t of daftar) {
    const s = sisaHari(t.tenggat, kini);
    const ambang = s < 0 ? "LEWAT" : AMBANG.find((a) => s <= a);
    if (!ambang) continue;
    const penerima = [t.pjId, ...(await atasanDari(t.pj)).map((a) => a.id)];
    terkirim += await kirimNotifikasi(penerima, {
      jenis: "RTLS_TENGGAT_DEKAT",
      judul: ambang === "LEWAT" ? `RTLS #${t.nomor} lewat tenggat — ${t.perkara.nomorLp}` : `H-${ambang}: tenggat RTLS #${t.nomor} — ${t.perkara.nomorLp}`,
      isi: `Tenggat ${fmtTanggal(t.tenggat)}${s === 0 ? " (hari ini)" : s > 0 ? ` (${s} hari lagi)` : ` (lewat ${-s} hari)`}. Status: ${LABEL_STATUS[t.status]}.`,
      tautan: tautan(t.perkaraId),
      kunci: `rtls:${t.id}:${ambang}:${isoTanggal(t.tenggat)}`,
    });
  }
  return terkirim;
}

let pindaiTerakhir = 0;
/** Dipanggil dari tata letak aplikasi: memindai paling sering 5 menit sekali per proses (cron `npm run notifikasi` tetap disarankan). */
export function perluPindai(kini = Date.now()) {
  if (kini - pindaiTerakhir < 5 * 60_000) return false;
  pindaiTerakhir = kini;
  return true;
}

