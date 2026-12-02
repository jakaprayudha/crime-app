/**
 * Pengiriman berkas ke Penuntut Umum (US-07) dan tanggapannya: P-19 (B-08) atau P-21.
 * Integrasi elektronik dengan Kejaksaan menyusul (fase 15); di sini P-19/P-21 dicatat manual dari surat yang diterima.
 */
import { z } from "zod";
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { simpanBerkas } from "../penyimpanan";
import { fmtTanggal } from "../hukum/tanggal";
import { atasanDari, kirimNotifikasi, unitDanAtasan } from "../notifikasi";
import { GalatBerkas } from "./matriks";
import { periksaKelengkapan, STATUS_BOLEH_KIRIM } from "./kelengkapan";
import { susunPdfBerkas } from "./pdf";
import { HARI_PEMENUHAN_P19, hariWib, isoTanggal, tambahHari, tanggalWib } from "../rtls/layanan";

async function wajibUbah(p: Pengguna, perkaraId: string, aksi: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi } });
    throw new GalatBerkas("Anda tidak berwenang atas berkas perkara ini");
  }
  return perkara;
}

/** US-07: kirim hanya bila semua unsur ≥ 2 alat bukti dan tidak ada checklist merah. PDF yang dikirim disimpan utuh. */
export async function kirimBerkas(p: Pengguna, perkaraId: string) {
  const perkara = await wajibUbah(p, perkaraId, "kirim berkas");
  const k = await periksaKelengkapan(perkaraId);
  if (!k.bolehKirim) {
    await catatAudit({ aksi: "KIRIM_BERKAS_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { penghalang: k.penghalang } });
    throw new GalatBerkas(`Berkas belum dapat dikirim: ${k.penghalang.join("; ")}`);
  }
  const ke = (await db.pengirimanBerkas.count({ where: { perkaraId } })) + 1;
  const pdf = await susunPdfBerkas(perkaraId, { olehNama: p.nama, label: `Pengiriman Tahap I ke-${ke}` });
  const simpan = await simpanBerkas(pdf.isi);
  const ringkasan = {
    matriks: { total: k.matriks.total, terbukti: k.matriks.terbukti },
    kuning: k.butir.filter((b) => b.warna === "kuning").map((b) => b.teks),
    daftarIsi: pdf.daftar.map((d) => ({ judul: d.judul, halaman: d.halaman })),
  };
  const kirim = await db.$transaction(async (tx) => {
    const r = await tx.perkara.updateMany({ where: { id: perkaraId, status: { in: STATUS_BOLEH_KIRIM } }, data: { status: "BERKAS_DIKIRIM" } });
    if (!r.count) throw new GalatBerkas("Status perkara berubah — muat ulang halaman");
    return tx.pengirimanBerkas.create({ data: { perkaraId, ke, dikirimOlehId: p.id, kunciPenyimpanan: simpan.kunci, sha256: simpan.sha256, ukuran: simpan.ukuran, halaman: pdf.halaman, ringkasan } });
  });
  await catatAudit({ aksi: "BERKAS_DIKIRIM", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { pengirimanId: kirim.id, ke, sha256: simpan.sha256, halaman: pdf.halaman } });
  await kirimNotifikasi((await atasanDari(p)).map((a) => a.id), {
    jenis: "BERKAS_DIKIRIM", judul: `Berkas dikirim ke Penuntut Umum — ${perkara.nomorLp}`, isi: `Tahap I ke-${ke}, ${pdf.halaman} halaman, oleh ${p.nama}.`, tautan: `/perkara/${perkaraId}/kelengkapan`,
  });
  return kirim;
}

async function pengirimanTerbuka(perkaraId: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  const kirim = await db.pengirimanBerkas.findFirst({ where: { perkaraId }, orderBy: { ke: "desc" } });
  if (perkara.status !== "BERKAS_DIKIRIM" || !kirim || kirim.hasil) throw new GalatBerkas("Tidak ada berkas yang sedang menunggu tanggapan Penuntut Umum");
  return { perkara, kirim };
}

const skemaTanggapan = z.object({
  nomorSurat: z.string().trim().min(3, "Nomor surat wajib diisi"),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal surat tidak valid").transform(tanggalWib),
  dokumenId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().optional()),
});

async function validasiTanggapan(perkaraId: string, input: unknown, jenisDok: string, dikirimPada: Date) {
  const r = skemaTanggapan.safeParse(input);
  if (!r.success) throw new GalatBerkas(r.error.issues[0].message);
  if (hariWib(r.data.tanggal) < hariWib(dikirimPada)) throw new GalatBerkas("Tanggal surat tidak boleh sebelum berkas dikirim");
  if (hariWib(r.data.tanggal) > hariWib(new Date())) throw new GalatBerkas("Tanggal surat tidak boleh di masa depan");
  if (r.data.dokumenId && !(await db.dokumen.findFirst({ where: { id: r.data.dokumenId, perkaraId, status: "AKTIF", jenisKode: jenisDok } })))
    throw new GalatBerkas("Dokumen surat harus dokumen aktif berjenis yang sesuai di berkas ini");
  return r.data;
}

/** B-08: setiap petunjuk P-19 menjadi tindakan RTLS (sumber P-19) yang wajib ditutup sebelum berkas dikirim ulang. */
export async function catatP19(p: Pengguna, perkaraId: string, input: { nomorSurat: unknown; tanggal: unknown; dokumenId?: unknown; petunjuk: string; pjId?: string }) {
  const perkara = await wajibUbah(p, perkaraId, "catat P-19");
  const { kirim } = await pengirimanTerbuka(perkaraId);
  const m = await validasiTanggapan(perkaraId, input, "P19", kirim.dikirimPada);
  const petunjuk = input.petunjuk.split("\n").map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);
  if (!petunjuk.length) throw new GalatBerkas("Tuliskan minimal satu petunjuk Jaksa (satu petunjuk per baris)");
  if (petunjuk.some((x) => x.length < 5)) throw new GalatBerkas("Setiap petunjuk minimal 5 karakter");
  const pjId = input.pjId || p.id;
  const pj = await db.pengguna.findFirst({ where: { id: pjId, aktif: true, roomId: perkara.unitId ?? "-", peran: { in: ["PENYIDIK", "KANIT"] } } });
  if (!pj) throw new GalatBerkas("Penanggung jawab harus penyidik/Kanit aktif di unit pemilik perkara");
  let tenggat = tambahHari(m.tanggal, HARI_PEMENUHAN_P19);
  if (perkara.targetP21 && hariWib(tenggat) > hariWib(perkara.targetP21)) tenggat = perkara.targetP21;
  if (hariWib(tenggat) < hariWib(new Date())) tenggat = tanggalWib(isoTanggal(new Date()));

  const p19 = await db.$transaction(async (tx) => {
    const ubah = await tx.pengirimanBerkas.updateMany({ where: { id: kirim.id, hasil: null }, data: { hasil: "P19", nomorHasil: m.nomorSurat, tanggalHasil: m.tanggal } });
    if (!ubah.count) throw new GalatBerkas("Tanggapan untuk pengiriman ini sudah dicatat");
    await tx.perkara.update({ where: { id: perkaraId }, data: { status: "P19" } });
    const ke = (await tx.p19.count({ where: { perkaraId } })) + 1;
    const dibuat = await tx.p19.create({
      data: { perkaraId, pengirimanId: kirim.id, nomorSurat: m.nomorSurat, tanggal: m.tanggal, dokumenId: m.dokumenId ?? null, dicatatOlehId: p.id, petunjuk: { create: petunjuk.map((teks, i) => ({ nomor: i + 1, teks })) } },
      include: { petunjuk: { orderBy: { nomor: "asc" } } },
    });
    const awal = ((await tx.tindakanRtls.aggregate({ where: { perkaraId }, _max: { nomor: true } }))._max.nomor ?? 0) + 1;
    for (const [i, x] of dibuat.petunjuk.entries())
      await tx.tindakanRtls.create({
        data: { perkaraId, nomor: awal + i, tindakan: `Penuhi petunjuk P-19 ke-${ke} nomor ${x.nomor}: ${x.teks}`, sumber: "P19", pjId, tenggat, petunjukP19Id: x.id, dibuatOlehId: p.id },
      });
    return { ...dibuat, ke, awal };
  });
  await catatAudit({ aksi: "P19_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { p19Id: p19.id, nomorSurat: m.nomorSurat, tanggal: m.tanggal.toISOString(), petunjuk: petunjuk.length, tenggat: tenggat.toISOString() } });
  const nomor = p19.petunjuk.map((_, i) => p19.awal + i);
  await kirimNotifikasi(await unitDanAtasan(perkara.unitId), {
    jenis: "P19_MASUK", judul: `P-19 masuk — ${perkara.nomorLp}`,
    isi: `${petunjuk.length} petunjuk Jaksa menjadi RTLS #${nomor.join(", #")} (tenggat ${fmtTanggal(tenggat)}), menunggu persetujuan atasan.`, tautan: `/perkara/${perkaraId}/rtls`,
  });
  return p19;
}

export async function catatP21(p: Pengguna, perkaraId: string, input: unknown) {
  const perkara = await wajibUbah(p, perkaraId, "catat P-21");
  const { kirim } = await pengirimanTerbuka(perkaraId);
  const m = await validasiTanggapan(perkaraId, input, "P21", kirim.dikirimPada);
  await db.$transaction(async (tx) => {
    const ubah = await tx.pengirimanBerkas.updateMany({ where: { id: kirim.id, hasil: null }, data: { hasil: "P21", nomorHasil: m.nomorSurat, tanggalHasil: m.tanggal } });
    if (!ubah.count) throw new GalatBerkas("Tanggapan untuk pengiriman ini sudah dicatat");
    await tx.perkara.update({ where: { id: perkaraId }, data: { status: "P21" } });
  });
  await catatAudit({ aksi: "P21_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { pengirimanId: kirim.id, nomorSurat: m.nomorSurat, tanggal: m.tanggal.toISOString(), targetP21: perkara.targetP21?.toISOString() ?? null } });
  await kirimNotifikasi(await unitDanAtasan(perkara.unitId), {
    jenis: "P21", judul: `Berkas lengkap (P-21) — ${perkara.nomorLp}`, isi: `P-21 tanggal ${fmtTanggal(m.tanggal)}.`, tautan: `/perkara/${perkaraId}/kelengkapan`,
  });
}
