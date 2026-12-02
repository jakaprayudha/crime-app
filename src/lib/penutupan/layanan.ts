/**
 * Fitur 7 (fase 14): keadilan restoratif (RJ, B-10) dan SP3. Persetujuan: usulan penyidik → Kanit (S) → Kasubdit/Direktur (S akhir).
 * Perkara ditutup "Selesai — RJ" / "SP3" dan tetap dapat diaudit; pemberitahuan kepada PU, pelapor, tersangka dibuat otomatis & dilacak.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import type { Pengguna, Prisma } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, jalurRoom, wherePerkara } from "../akses";
import { fmtTanggal } from "../hukum/tanggal";
import { namaTampil } from "../perkara/tampil";
import { huruf, Penulis } from "../berkas/pdf";
import { anggotaUnit, kirimNotifikasi, unitDanAtasan } from "../notifikasi";
import { STATUS_AKHIR as BB_AKHIR } from "../barang-bukti/layanan";
import { tanggalWib } from "../rtls/layanan";

export class GalatPenutupan extends Error {}

export const ALASAN_SP3 = { TIDAK_CUKUP_BUKTI: "Tidak terdapat cukup bukti", BUKAN_TINDAK_PIDANA: "Peristiwa tersebut bukan merupakan tindak pidana", DEMI_HUKUM: "Dihentikan demi hukum" } as const;
export const RINCIAN_DEMI_HUKUM = ["Tersangka meninggal dunia", "Nebis in idem", "Kedaluwarsa", "Pengaduan dicabut (delik aduan)"];
export const LABEL_STATUS_PENUTUPAN = { USULAN: "Usulan — menunggu Kanit", DISETUJUI_KANIT: "Disetujui Kanit — menunggu Kasubdit/Direktur", FINAL: "Final", DITOLAK: "Ditolak" } as const;
/** Status perkara yang dapat diusulkan ditutup (bukan sedang di Penuntut Umum / sudah selesai). */
const STATUS_BOLEH_TUTUP = ["PENYIDIKAN", "P19"];

// ───────────── B-10: syarat RJ ─────────────

type SyaratRj = { ancamanMaksBulan: number; kecualiUu: string[]; kecualiPidanaMatiAtauSeumurHidup: boolean; residivisDilarang: boolean; wajibAdaKorban: boolean };
let cache: SyaratRj | null = null;
const syarat = () => (cache ??= JSON.parse(readFileSync(path.join(process.cwd(), "data/hukum/syarat-rj.json"), "utf8")) as SyaratRj);

/** Penanda perkara yang memenuhi syarat RJ (berlabel saran; keputusan tetap pada gelar & atasan). */
export async function evaluasiRj(perkaraId: string) {
  const s = syarat();
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { pasal: { include: { pasalVersi: { include: { pasal: true } } } }, pihak: true } });
  const gagal: string[] = [];
  if (!perkara.pasal.length) gagal.push("Belum ada pasal yang disangkakan");
  for (const x of perkara.pasal) {
    const v = x.pasalVersi;
    if (s.kecualiUu.includes(v.pasal.uuKode)) gagal.push(`Tindak pidana ${v.pasal.uuKode.replace("UU_", "")} dikecualikan dari RJ`);
    if (s.kecualiPidanaMatiAtauSeumurHidup && (v.pidanaMati || v.seumurHidup)) gagal.push(`Pasal ${v.pasal.nomor} diancam pidana mati/seumur hidup`);
    if ((v.penjaraMaksBulan ?? 0) > s.ancamanMaksBulan) gagal.push(`Pasal ${v.pasal.nomor}: ancaman ${v.penjaraMaksBulan} bulan > ${s.ancamanMaksBulan} bulan`);
  }
  if (s.residivisDilarang && perkara.pihak.some((x) => x.peran === "TERSANGKA" && x.residivis)) gagal.push("Tersangka residivis");
  if (s.wajibAdaKorban && !perkara.pihak.some((x) => x.peran === "KORBAN" || x.peran === "PELAPOR")) gagal.push("Tidak ada korban/pelapor untuk perdamaian");
  return { memenuhi: gagal.length === 0, gagal: [...new Set(gagal)] };
}

// ───────────── Usulan ─────────────

const skema = z.object({
  jenis: z.enum(["RJ", "SP3"]),
  alasan: z.string().min(1, "Pilih alasan"),
  rincian: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().trim().max(3000).optional()),
  dasarHukum: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().trim().max(500).optional()),
  gelarDokumenId: z.string().min(1, "Tautkan notulen/hasil gelar perkara"),
  pemohon: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().trim().max(300).optional()),
  pertemuan: z.array(z.object({ tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), hadir: z.string().trim().min(3), tokoh: z.string().trim().optional() })).default([]),
  kesepakatanDokumenId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().optional()),
  pemenuhanDokumenId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().optional()),
});

async function dokumen(perkaraId: string, id: string | undefined, jenis: string, label: string) {
  if (!id) throw new GalatPenutupan(`${label} wajib dilampirkan`);
  if (!(await db.dokumen.findFirst({ where: { id, perkaraId, status: "AKTIF", jenisKode: jenis } }))) throw new GalatPenutupan(`${label} harus dokumen aktif berjenis yang sesuai`);
}

export async function usulkan(p: Pengguna, perkaraId: string, input: unknown) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "usul penutupan" } });
    throw new GalatPenutupan("Anda tidak berwenang mengusulkan penutupan perkara ini");
  }
  if (!STATUS_BOLEH_TUTUP.includes(perkara.status)) throw new GalatPenutupan("Perkara tidak dalam tahap penyidikan");
  if (await db.penutupan.findFirst({ where: { perkaraId, status: { in: ["USULAN", "DISETUJUI_KANIT"] } } })) throw new GalatPenutupan("Masih ada usulan penutupan yang diproses");
  const r = skema.safeParse(input);
  if (!r.success) throw new GalatPenutupan(r.error.issues[0].message);
  const m = r.data;
  await dokumen(perkaraId, m.gelarDokumenId, "NOTULEN_GELAR", "Notulen gelar perkara");
  if (m.jenis === "SP3") {
    if (!(m.alasan in ALASAN_SP3)) throw new GalatPenutupan("Alasan SP3 harus dari daftar baku");
    if (m.alasan === "DEMI_HUKUM" && !RINCIAN_DEMI_HUKUM.includes(m.rincian ?? "")) throw new GalatPenutupan(`Penghentian demi hukum wajib menyebut alasannya: ${RINCIAN_DEMI_HUKUM.join(" / ")}`);
  } else {
    const ev = await evaluasiRj(perkaraId);
    if (!ev.memenuhi) throw new GalatPenutupan(`Perkara tidak memenuhi syarat keadilan restoratif: ${ev.gagal.join("; ")}`);
    if (!m.pemohon) throw new GalatPenutupan("Sebutkan pemohon RJ");
    if (!m.pertemuan.length) throw new GalatPenutupan("Catat minimal satu pertemuan perdamaian (tanggal & yang hadir)");
    await dokumen(perkaraId, m.kesepakatanDokumenId, "KESEPAKATAN_RJ", "Kesepakatan perdamaian");
    await dokumen(perkaraId, m.pemenuhanDokumenId, "PEMENUHAN_RJ", "Bukti pemenuhan kewajiban");
  }
  const x = await db.penutupan.create({
    data: {
      perkaraId, jenis: m.jenis, alasan: m.jenis === "RJ" ? "PERDAMAIAN" : m.alasan, rincian: m.rincian ?? null, dasarHukum: m.dasarHukum ?? null, gelarDokumenId: m.gelarDokumenId,
      pemohon: m.pemohon ?? null, pertemuan: m.pertemuan as Prisma.InputJsonValue, kesepakatanDokumenId: m.kesepakatanDokumenId ?? null, pemenuhanDokumenId: m.pemenuhanDokumenId ?? null,
      diusulkanOlehId: p.id, ...(p.peran === "KANIT" ? { status: "DISETUJUI_KANIT" as const, kanitId: p.id, kanitPada: new Date() } : {}),
    },
  });
  await catatAudit({ aksi: `${m.jenis}_DIUSULKAN`, penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { penutupanId: x.id, alasan: x.alasan, rincian: m.rincian ?? null } });
  await kirimNotifikasi(await unitDanAtasan(perkara.unitId), { jenis: "PENUTUPAN_USULAN", judul: `Usulan ${m.jenis === "RJ" ? "penyelesaian RJ" : "SP3"} — ${perkara.nomorLp}`, isi: `Diajukan ${p.nama}; menunggu persetujuan.`, tautan: `/perkara/${perkaraId}/penutupan` });
  return x;
}

// ───────────── Persetujuan bertingkat ─────────────

export async function putuskan(p: Pengguna, id: string, setuju: boolean, catatan: string, verifikasiPemenuhan = false) {
  const x = await db.penutupan.findUnique({ where: { id }, include: { perkara: true } });
  if (!x) throw new GalatPenutupan("Usulan tidak ditemukan");
  const dalamCakupan = !!(await db.perkara.findFirst({ where: { AND: [{ id: x.perkaraId }, await wherePerkara(p)] }, select: { id: true } }));
  const tahap = x.status === "USULAN" ? "KANIT" : x.status === "DISETUJUI_KANIT" ? "AKHIR" : null;
  if (!tahap) throw new GalatPenutupan("Usulan sudah diputuskan");
  // Unit tanpa Kanit aktif: tahap pertama diputuskan Kasubdit/Direktur; tahap akhir tetap oleh orang yang berbeda.
  const adaKanit = !!x.perkara.unitId && (await db.pengguna.count({ where: { roomId: x.perkara.unitId, peran: "KANIT", aktif: true } })) > 0;
  const atasan = p.peran === "KASUBDIT" || p.peran === "DIREKTUR";
  const berhak = dalamCakupan && (tahap === "KANIT" ? p.peran === "KANIT" || (!adaKanit && atasan) : atasan && p.id !== x.kanitId);
  if (!berhak) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { aksi: "putuskan penutupan", tahap } });
    throw new GalatPenutupan(tahap === "KANIT" ? "Tahap ini diputuskan Kanit unit" : "Keputusan akhir oleh Kasubdit/Direktur (bukan yang memutus tahap pertama)");
  }
  if (x.diusulkanOlehId === p.id) throw new GalatPenutupan("Pengusul tidak dapat menyetujui usulannya sendiri");
  if (!setuju) {
    if (catatan.trim().length < 10) throw new GalatPenutupan("Alasan penolakan wajib (min. 10 karakter)");
    await db.penutupan.update({ where: { id }, data: { status: "DITOLAK", catatanKeputusan: catatan.trim(), ...(tahap === "KANIT" ? { kanitId: p.id, kanitPada: new Date() } : { finalOlehId: p.id, finalPada: new Date() }) } });
    await catatAudit({ aksi: `${x.jenis}_DITOLAK`, penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { penutupanId: id, catatan } });
    await kirimNotifikasi([x.diusulkanOlehId], { jenis: "PENUTUPAN_KEPUTUSAN", judul: `Usulan ${x.jenis} ditolak — ${x.perkara.nomorLp}`, isi: catatan, tautan: `/perkara/${x.perkaraId}/penutupan` });
    return;
  }
  if (tahap === "KANIT") {
    if (x.jenis === "RJ" && !verifikasiPemenuhan) throw new GalatPenutupan("Verifikasi kesepakatan & pemenuhan kewajiban perdamaian terlebih dahulu");
    await db.penutupan.update({ where: { id }, data: { status: "DISETUJUI_KANIT", kanitId: p.id, kanitPada: new Date(), pemenuhanTerverifikasi: x.jenis === "RJ" ? true : x.pemenuhanTerverifikasi } });
    await catatAudit({ aksi: `${x.jenis}_DISETUJUI_KANIT`, penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { penutupanId: id } });
    return;
  }
  // Keputusan akhir: tahanan harus sudah dibebaskan; status perkara berubah; pemberitahuan dibuat.
  if (!STATUS_BOLEH_TUTUP.includes(x.perkara.status)) throw new GalatPenutupan("Status perkara berubah — muat ulang halaman");
  if (await db.tahanan.count({ where: { perkaraId: x.perkaraId, status: { in: ["AKTIF", "HARUS_DIBEBASKAN"] } } })) throw new GalatPenutupan("Masih ada tersangka dalam tahanan — catat pembebasannya lebih dulu");
  const pihak = await db.pihak.findMany({ where: { perkaraId: x.perkaraId } });
  await db.$transaction([
    db.penutupan.update({ where: { id }, data: { status: "FINAL", finalOlehId: p.id, finalPada: new Date(), catatanKeputusan: catatan.trim() || null } }),
    db.perkara.update({ where: { id: x.perkaraId }, data: { status: x.jenis === "RJ" ? "SELESAI_RJ" : "SP3" } }),
    db.pemberitahuanPenutupan.createMany({
      data: [
        { penutupanId: id, penerima: "PENUNTUT_UMUM", namaTujuan: "Kepala Kejaksaan / Penuntut Umum" },
        ...pihak.filter((y) => y.peran === "PELAPOR" || y.peran === "TERSANGKA").map((y) => ({ penutupanId: id, penerima: y.peran, pihakId: y.id, namaTujuan: namaTampil(y, x.perkara.tempusMulai) })),
      ],
    }),
  ]);
  const bbTerbuka = await db.barangBukti.count({ where: { perkaraId: x.perkaraId, status: { notIn: BB_AKHIR } } });
  await catatAudit({ aksi: `${x.jenis}_FINAL`, penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { penutupanId: id, statusPerkara: x.jenis === "RJ" ? "SELESAI_RJ" : "SP3", bbBelumDikembalikan: bbTerbuka } });
  await kirimNotifikasi([...(await anggotaUnit(x.perkara.unitId)).map((u) => u.id)], {
    jenis: "PENUTUPAN_FINAL", judul: `Perkara ditutup ${x.jenis === "RJ" ? "(Selesai — RJ)" : "(SP3)"} — ${x.perkara.nomorLp}`,
    isi: `Kirim pemberitahuan kepada Penuntut Umum, pelapor, dan tersangka.${bbTerbuka ? ` ${bbTerbuka} barang bukti belum dikembalikan/dimusnahkan.` : ""}`, tautan: `/perkara/${x.perkaraId}/penutupan`,
  });
}

// ───────────── Pemberitahuan (dibuat otomatis, pengiriman dilacak) ─────────────

export async function suratPemberitahuan(pemberitahuanId: string) {
  const b = await db.pemberitahuanPenutupan.findUniqueOrThrow({ where: { id: pemberitahuanId }, include: { penutupan: { include: { perkara: { include: { unit: true } } } } } });
  const x = b.penutupan, perkara = x.perkara;
  const sp3 = await db.dokumen.findFirst({ where: { perkaraId: perkara.id, jenisKode: "SP3", status: "AKTIF" }, orderBy: { dibuatPada: "desc" } });
  const kop = perkara.unit ? (await jalurRoom(perkara.unit)).slice(0, 2).map((r) => r.nama.toUpperCase()) : [];
  const doc = await PDFDocument.create();
  const w = new Penulis(doc, await huruf(doc));
  w.teks("KEPOLISIAN NEGARA REPUBLIK INDONESIA", { tebal: true });
  for (const k of kop) w.teks(k, { tebal: true });
  w.jarak(14);
  w.teks(`Perihal: Pemberitahuan ${x.jenis === "SP3" ? "penghentian penyidikan" : "penyelesaian perkara berdasarkan keadilan restoratif"}`);
  w.teks(`Tanggal: ${fmtTanggal(x.finalPada ?? new Date())}`);
  w.jarak(10);
  w.teks(`Kepada Yth. ${b.namaTujuan}`, { tebal: true });
  w.jarak(10);
  w.teks(`Dengan ini diberitahukan bahwa penyidikan perkara ${perkara.judul} berdasarkan Laporan Polisi Nomor ${perkara.nomorLp} tanggal ${fmtTanggal(perkara.tanggalLp)} ${x.jenis === "SP3" ? `dihentikan dengan alasan: ${ALASAN_SP3[x.alasan as keyof typeof ALASAN_SP3]}${x.rincian ? ` (${x.rincian})` : ""}` : "diselesaikan melalui keadilan restoratif setelah tercapai kesepakatan perdamaian dan kewajiban dipenuhi"}.`);
  if (sp3) w.teks(`Dasar: Surat Perintah Penghentian Penyidikan Nomor ${sp3.nomorSurat ?? "-"} tanggal ${fmtTanggal(sp3.tanggalDokumen)}.`);
  if (x.dasarHukum) w.teks(`Dasar hukum: ${x.dasarHukum}.`);
  w.jarak(30);
  w.teks("Penyidik,", { indent: 300 });
  w.jarak(20);
  w.teks("Draf dari Sistem Berkas Perkara — tanda tangani sebelum dikirim.", { ukuran: 8, warna: [0.4, 0.4, 0.4] });
  return { isi: Buffer.from(await doc.save()), perkaraId: perkara.id };
}

export async function catatPengirimanPemberitahuan(p: Pengguna, id: string, input: { cara: string; dikirimPada: string; diterimaPada?: string; dokumenBuktiId?: string }) {
  const b = await db.pemberitahuanPenutupan.findUnique({ where: { id }, include: { penutupan: { include: { perkara: true } } } });
  if (!b) throw new GalatPenutupan("Pemberitahuan tidak ditemukan");
  if (!(await bolehUbahPerkara(p, { ...b.penutupan.perkara, statusPenempatan: b.penutupan.perkara.statusPenempatan }))) throw new GalatPenutupan("Anda tidak berwenang");
  if (!["LANGSUNG", "POS", "KURIR", "ELEKTRONIK"].includes(input.cara)) throw new GalatPenutupan("Cara pengiriman tidak dikenal");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dikirimPada)) throw new GalatPenutupan("Tanggal kirim wajib diisi");
  if (input.dokumenBuktiId && !(await db.dokumen.findFirst({ where: { id: input.dokumenBuktiId, perkaraId: b.penutupan.perkaraId, jenisKode: "BUKTI_PEMBERITAHUAN", status: "AKTIF" } }))) throw new GalatPenutupan("Bukti harus dokumen 'Tanda terima pemberitahuan'");
  await db.pemberitahuanPenutupan.update({ where: { id }, data: { cara: input.cara, dikirimPada: tanggalWib(input.dikirimPada), diterimaPada: input.diterimaPada ? tanggalWib(input.diterimaPada) : null, dokumenBuktiId: input.dokumenBuktiId || null, olehId: p.id } });
  await catatAudit({ aksi: "PEMBERITAHUAN_PENUTUPAN_DIKIRIM", penggunaId: p.id, objekJenis: "Perkara", objekId: b.penutupan.perkaraId, detail: { pemberitahuanId: id, penerima: b.penerima, cara: input.cara } });
}

/** Bila praperadilan atas SP3 dikabulkan: perkara dibuka kembali (riwayat penutupan tetap tersimpan). */
export async function bukaKembali(perkaraId: string, olehId: string, alasan: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  if (perkara.status !== "SP3" && perkara.status !== "SELESAI_RJ") return false;
  await db.perkara.update({ where: { id: perkaraId }, data: { status: "PENYIDIKAN" } });
  await catatAudit({ aksi: "PERKARA_DIBUKA_KEMBALI", penggunaId: olehId, objekJenis: "Perkara", objekId: perkaraId, detail: { dari: perkara.status, alasan } });
  return true;
}
