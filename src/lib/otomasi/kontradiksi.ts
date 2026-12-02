/**
 * K-02: deteksi kontradiksi kronologis. Dua entri peristiwa dianggap "peristiwa yang sama" bila berbagi unsur & pihak dan
 * uraiannya mirip, tetapi bersumber dari dokumen berbeda. Kontradiksi = rentang waktu tidak bersinggungan melebihi toleransi,
 * atau tempat berbeda. Hasilnya: kedua entri ditandai bertentangan + tindakan RTLS klarifikasi (berlabel saran, tetap wajib disetujui).
 */
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { hitungKeyakinan } from "../kronologis/layanan";
import { buatTindakan, isoTanggal, tambahHari } from "../rtls/layanan";
import { konfigurasiUntukRoom } from "../akses";
import { jaccard } from "./teks";

export const AMBANG_MIRIP = 0.35;
export const TOLERANSI_JAM = 2;
export const TOLERANSI_JAM_PERKIRAAN = 6;
const JAM = 3_600_000;

type E = { id: string; waktuMulai: Date; waktuSelesai: Date | null; perkiraan: boolean; tempat: string | null; perbuatan: string; pihak: { pihakId: string }[]; unsur: { unsurId: string }[]; sumber: { dokumenId: string; dokumen: { status: string; judul: string } }[] };

/** Bandingkan dua entri (murni). */
export function bandingkan(a: E, b: E) {
  const unsurSama = a.unsur.some((u) => b.unsur.some((v) => v.unsurId === u.unsurId));
  const pihakSama = a.pihak.some((x) => b.pihak.some((y) => y.pihakId === x.pihakId));
  const sa = new Set(a.sumber.filter((s) => s.dokumen.status === "AKTIF").map((s) => s.dokumenId));
  const sb = new Set(b.sumber.filter((s) => s.dokumen.status === "AKTIF").map((s) => s.dokumenId));
  const sumberBeda = sa.size > 0 && sb.size > 0 && [...sa].some((d) => !sb.has(d)) && [...sb].some((d) => !sa.has(d));
  const mirip = jaccard(a.perbuatan, b.perbuatan);
  if (!unsurSama || !pihakSama || !sumberBeda || mirip < AMBANG_MIRIP) return [];
  const hasil: { jenis: "WAKTU" | "TEMPAT"; detail: string }[] = [];
  const [a1, a2] = [+a.waktuMulai, +(a.waktuSelesai ?? a.waktuMulai)], [b1, b2] = [+b.waktuMulai, +(b.waktuSelesai ?? b.waktuMulai)];
  const jarak = Math.max(0, Math.max(a1, b1) - Math.min(a2, b2)) / JAM;
  const toleransi = a.perkiraan || b.perkiraan ? TOLERANSI_JAM_PERKIRAAN : TOLERANSI_JAM;
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  if (jarak > toleransi) hasil.push({ jenis: "WAKTU", detail: `${fmt(a.waktuMulai)} vs ${fmt(b.waktuMulai)} (selisih ±${Math.round(jarak)} jam)` });
  if (a.tempat && b.tempat && jaccard(a.tempat, b.tempat) < 0.3 && !a.tempat.toLowerCase().includes(b.tempat.toLowerCase()) && !b.tempat.toLowerCase().includes(a.tempat.toLowerCase()))
    hasil.push({ jenis: "TEMPAT", detail: `"${a.tempat}" vs "${b.tempat}"` });
  return hasil;
}

const includeE = { pihak: true, unsur: true, sumber: { include: { dokumen: true } } } as const;

/** Jalankan deteksi untuk satu perkara. Kontradiksi baru → tandai + RTLS klarifikasi; yang tidak lagi berbeda → selesai otomatis. */
export async function deteksiKontradiksi(p: Pengguna, perkaraId: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { unit: true } });
  const entri = await db.entriKronologis.findMany({ where: { perkaraId, jalur: "PERISTIWA" }, include: includeE, orderBy: { waktuMulai: "asc" } });
  const ada = await db.kontradiksi.findMany({ where: { perkaraId } });
  const temuan: { a: E; b: E; jenis: "WAKTU" | "TEMPAT"; detail: string }[] = [];
  for (let i = 0; i < entri.length; i++) for (let j = i + 1; j < entri.length; j++) for (const k of bandingkan(entri[i], entri[j])) temuan.push({ a: entri[i], b: entri[j], ...k });
  const kunci = (a: string, b: string, j: string) => `${a}|${b}|${j}`;
  const kini = new Set(temuan.map((t) => kunci(t.a.id, t.b.id, t.jenis)));
  let baru = 0, selesai = 0;
  // Selesai otomatis bila perbedaan sudah hilang (entri diperbaiki/dihapus)
  for (const k of ada.filter((x) => x.status === "TERBUKA" && !kini.has(kunci(x.entriAId, x.entriBId, x.jenis)))) {
    await db.kontradiksi.update({ where: { id: k.id }, data: { status: "DISELESAIKAN", catatan: "Perbedaan tidak lagi terdeteksi setelah kronologis diperbarui" } });
    await lepasTanda([k.entriAId, k.entriBId]);
    selesai++;
  }
  const bolehRtls = await bolehUbahPerkara(p, perkara);
  const konfig = perkara.unit ? await konfigurasiUntukRoom(perkara.unit) : null;
  for (const t of temuan) {
    if (ada.some((x) => kunci(x.entriAId, x.entriBId, x.jenis) === kunci(t.a.id, t.b.id, t.jenis))) continue;
    const k = await db.kontradiksi.create({ data: { perkaraId, entriAId: t.a.id, entriBId: t.b.id, jenis: t.jenis, detail: t.detail } });
    baru++;
    for (const e of [t.a, t.b]) {
      const lama = await db.entriKronologis.findUniqueOrThrow({ where: { id: e.id } });
      if (!lama.ditandaiBertentangan) await db.entriKronologis.update({ where: { id: e.id }, data: { ditandaiBertentangan: true, catatanBertentangan: `[Sistem] Berbeda ${t.jenis === "WAKTU" ? "waktu" : "tempat"} dengan entri lain: ${t.detail}` } });
      await hitungKeyakinan(e.id);
    }
    if (bolehRtls) {
      let tenggat = tambahHari(new Date(), konfig?.konfig.tenggatRtlsHari ?? 14);
      if (perkara.targetP21 && tenggat > perkara.targetP21) tenggat = perkara.targetP21;
      const sumberA = t.a.sumber.map((s) => s.dokumen.judul).join(", "), sumberB = t.b.sumber.map((s) => s.dokumen.judul).join(", ");
      const unsur = t.a.unsur.filter((u) => t.b.unsur.some((v) => v.unsurId === u.unsurId)).map((u) => u.unsurId);
      try {
        const r = await buatTindakan(p, perkaraId, {
          tindakan: `[Saran sistem] Klarifikasi perbedaan ${t.jenis === "WAKTU" ? "waktu" : "tempat"} (${t.detail}) antara ${sumberA} dan ${sumberB}: periksa ulang/konfrontasi saksi`,
          sumber: "KONTRADIKSI_KRONOLOGIS", unsurIds: unsur, pjId: p.id, tenggat: isoTanggal(tenggat),
        });
        await db.kontradiksi.update({ where: { id: k.id }, data: { tindakanRtlsId: r.id } });
      } catch { /* PJ bukan penyidik unit (mis. Kanit lintas) → tetap tercatat; saran RTLS muncul di halaman RTLS */ }
    }
    await catatAudit({ aksi: "KONTRADIKSI_TERDETEKSI", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { kontradiksiId: k.id, jenis: t.jenis, entriA: t.a.id, entriB: t.b.id, detail: t.detail } });
  }
  return { baru, selesai, terbuka: (await db.kontradiksi.count({ where: { perkaraId, status: "TERBUKA" } })) };
}

/** Lepas tanda bertentangan buatan sistem bila entri tidak lagi terlibat kontradiksi terbuka. */
async function lepasTanda(ids: string[]) {
  for (const id of ids) {
    const masih = await db.kontradiksi.count({ where: { status: "TERBUKA", OR: [{ entriAId: id }, { entriBId: id }] } });
    const e = await db.entriKronologis.findUnique({ where: { id } });
    if (!e || masih || !e.catatanBertentangan?.startsWith("[Sistem]")) continue;
    await db.entriKronologis.update({ where: { id }, data: { ditandaiBertentangan: false, catatanBertentangan: null } });
    await hitungKeyakinan(id);
  }
}

export async function putuskanKontradiksi(p: Pengguna, id: string, status: "DISELESAIKAN" | "BUKAN_KONTRADIKSI", catatan: string) {
  const k = await db.kontradiksi.findUnique({ where: { id }, include: { perkara: true } });
  if (!k) throw new Error("Kontradiksi tidak ditemukan");
  if (!(await bolehUbahPerkara(p, k.perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: k.perkaraId, detail: { aksi: "putuskan kontradiksi" } });
    throw new Error("Anda tidak berwenang");
  }
  if (k.status !== "TERBUKA") throw new Error("Kontradiksi sudah diputuskan");
  if (catatan.trim().length < 10) throw new Error("Jelaskan keputusan (min. 10 karakter)");
  await db.kontradiksi.update({ where: { id }, data: { status, catatan: catatan.trim(), diputuskanOlehId: p.id } });
  await lepasTanda([k.entriAId, k.entriBId]);
  await catatAudit({ aksi: "KONTRADIKSI_DIPUTUSKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: k.perkaraId, detail: { kontradiksiId: id, status, catatan } });
}
