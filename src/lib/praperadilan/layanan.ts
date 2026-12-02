/**
 * Praperadilan (fase 14, Fitur 7): pencatatan permohonan & jadwal sidang, paket jawaban otomatis dari berkas
 * (surat perintah, berita acara, bukti pemenuhan hak, kronologis penanganan), putusan → RTLS pemulihan bila dikabulkan.
 */
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import type { ObjekPraperadilan, Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, wherePerkara } from "../akses";
import { fmtTanggal } from "../hukum/tanggal";
import { namaTampil } from "../perkara/tampil";
import { huruf, Penulis, tambahkanDokumen } from "../berkas/pdf";
import { kepatuhanSesi } from "../hak/layanan";
import { buatTindakan, isoTanggal, tambahHari, tanggalWib } from "../rtls/layanan";
import { kirimNotifikasi, unitDanAtasan } from "../notifikasi";
import { bukaKembali } from "../penutupan/layanan";

export class GalatPraperadilan extends Error {}

export const LABEL_OBJEK: Record<ObjekPraperadilan, string> = { PENANGKAPAN: "Sah tidaknya penangkapan", PENAHANAN: "Sah tidaknya penahanan", PENYITAAN: "Sah tidaknya penyitaan", PENETAPAN_TERSANGKA: "Sah tidaknya penetapan tersangka", SP3: "Sah tidaknya penghentian penyidikan", LAINNYA: "Lainnya" };
/** Dokumen yang dihimpun ke paket jawaban per objek. */
const DOKUMEN_OBJEK: Record<ObjekPraperadilan, string[]> = {
  PENANGKAPAN: ["SPRINDIK", "SP_KAP", "BA_KAP", "PEMBERITAHUAN_KELUARGA"],
  PENAHANAN: ["SPRINDIK", "SP_KAP", "BA_KAP", "SP_HAN", "BA_HAN", "PERMINTAAN_PERPANJANGAN_HAN", "PERPANJANGAN_HAN", "PEMBERITAHUAN_KELUARGA"],
  PENYITAAN: ["SPRINDIK", "SP_SITA", "BA_SITA", "PENETAPAN_PN"],
  PENETAPAN_TERSANGKA: ["LP", "SPRINDIK", "SPDP", "NOTULEN_GELAR", "BAP_SAKSI", "BAP_AHLI", "BAP_TERSANGKA"],
  SP3: ["NOTULEN_GELAR", "SP3", "RESUME"],
  LAINNYA: ["LP", "SPRINDIK", "SPDP"],
};
const PEMULIHAN: Record<ObjekPraperadilan, string> = {
  PENANGKAPAN: "Bebaskan tersangka dan pulihkan hak-haknya sesuai putusan praperadilan",
  PENAHANAN: "Keluarkan tersangka dari tahanan dan pulihkan hak-haknya sesuai putusan praperadilan",
  PENYITAAN: "Kembalikan barang sitaan kepada yang berhak sesuai putusan praperadilan",
  PENETAPAN_TERSANGKA: "Cabut penetapan tersangka dan tinjau ulang alat bukti sesuai putusan praperadilan",
  SP3: "Lanjutkan penyidikan sesuai putusan praperadilan",
  LAINNYA: "Laksanakan amar putusan praperadilan",
};

async function wajibUbah(p: Pengguna, perkaraId: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "praperadilan" } });
    throw new GalatPraperadilan("Anda tidak berwenang atas praperadilan perkara ini");
  }
  return perkara;
}

const skema = z.object({
  objek: z.enum(Object.keys(LABEL_OBJEK) as [ObjekPraperadilan, ...ObjekPraperadilan[]]),
  pemohon: z.string().trim().min(3, "Pemohon wajib diisi"),
  nomorPerkaraPn: z.string().trim().min(3, "Nomor perkara praperadilan wajib diisi"),
  pengadilan: z.string().trim().min(3, "Pengadilan negeri wajib diisi"),
  kuasaHukum: z.string().trim().min(3, "Kuasa hukum Polri wajib diisi"),
  jadwalSidang: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).default([]),
});

export async function catatPraperadilan(p: Pengguna, perkaraId: string, input: unknown) {
  const perkara = await wajibUbah(p, perkaraId);
  const r = skema.safeParse(input);
  if (!r.success) throw new GalatPraperadilan(r.error.issues[0].message);
  const m = r.data;
  const x = await db.praperadilan.create({ data: { perkaraId, objek: m.objek, pemohon: m.pemohon, nomorPerkaraPn: m.nomorPerkaraPn, pengadilan: m.pengadilan, kuasaHukum: m.kuasaHukum, jadwalSidang: m.jadwalSidang.map((j) => new Date(j.length === 16 ? j + ":00+07:00" : j)), dibuatOlehId: p.id } });
  await catatAudit({ aksi: "PRAPERADILAN_DICATAT", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { praperadilanId: x.id, objek: m.objek, nomor: m.nomorPerkaraPn } });
  const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
  await kirimNotifikasi([...(await unitDanAtasan(perkara.unitId)), ...wassidik.map((w) => w.id)], { jenis: "PRAPERADILAN", judul: `Permohonan praperadilan — ${perkara.nomorLp}`, isi: `${LABEL_OBJEK[m.objek]} (${m.nomorPerkaraPn}).`, tautan: `/perkara/${perkaraId}/penutupan` });
  return x;
}

export async function tambahJadwal(p: Pengguna, id: string, jadwal: string) {
  const x = await db.praperadilan.findUniqueOrThrow({ where: { id } });
  await wajibUbah(p, x.perkaraId);
  const d = new Date(jadwal.length === 16 ? jadwal + ":00+07:00" : jadwal);
  if (isNaN(d.getTime())) throw new GalatPraperadilan("Jadwal tidak valid");
  await db.praperadilan.update({ where: { id }, data: { jadwalSidang: [...x.jadwalSidang, d].sort((a, b) => +a - +b) } });
  await catatAudit({ aksi: "PRAPERADILAN_JADWAL", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { praperadilanId: id, jadwal: d.toISOString() } });
}

/** Paket jawaban: ringkasan, kronologis penanganan, bukti pemenuhan hak, lalu dokumen dasar sesuai objek. */
export async function paketJawaban(p: Pengguna, id: string) {
  const x = await db.praperadilan.findUnique({ where: { id }, include: { perkara: true } });
  if (!x || !(await db.perkara.findFirst({ where: { AND: [{ id: x.perkaraId }, await wherePerkara(p)] }, select: { id: true } }))) throw new GalatPraperadilan("Praperadilan tidak ditemukan");
  const [entri, sesi, dokumen] = await Promise.all([
    db.entriKronologis.findMany({ where: { perkaraId: x.perkaraId, jalur: "PENANGANAN" }, orderBy: { waktuMulai: "asc" } }),
    db.sesiPemeriksaan.findMany({ where: { perkaraId: x.perkaraId, status: "SELESAI" }, include: { pihak: true }, orderBy: { jadwal: "asc" } }),
    db.dokumen.findMany({ where: { perkaraId: x.perkaraId, status: "AKTIF", jenisKode: { in: [...DOKUMEN_OBJEK[x.objek], "PEMBERITAHUAN_HAK", "PENOLAKAN_ADVOKAT"] } }, include: { jenis: true, versi: { orderBy: { versi: "desc" }, take: 1 } }, orderBy: [{ tanggalDokumen: "asc" }, { dibuatPada: "asc" }] }),
  ]);
  const doc = await PDFDocument.create();
  const f = await huruf(doc);
  const w = new Penulis(doc, f);
  w.teks("PAKET JAWABAN PRAPERADILAN", { ukuran: 15, tebal: true, tengah: true });
  w.teks(`${x.nomorPerkaraPn} — ${x.pengadilan}`, { tengah: true });
  w.jarak(12);
  for (const [k, v] of [["Perkara", `${x.perkara.nomorLp} — ${x.perkara.judul}`], ["Objek", LABEL_OBJEK[x.objek]], ["Pemohon", x.pemohon], ["Kuasa hukum Polri", x.kuasaHukum], ["Jadwal sidang", x.jadwalSidang.map((j) => fmtTanggal(j)).join(", ") || "-"]] as const) w.teks(`${k}: ${v}`);
  w.jarak(10);
  w.teks("I. KRONOLOGIS PENANGANAN", { tebal: true });
  entri.forEach((e, i) => w.teks(`${i + 1}. ${fmtTanggal(e.waktuMulai)} — ${e.perbuatan}`, { ukuran: 9.5 }));
  if (!entri.length) w.teks("(belum ada entri penanganan)");
  w.jarak(8);
  w.teks("II. BUKTI PEMENUHAN HAK PARA PIHAK", { tebal: true });
  for (const s of sesi) {
    const t = kepatuhanSesi(s, s.pihak);
    w.teks(`Pemeriksaan #${s.nomor} ${namaTampil(s.pihak, x.perkara.tempusMulai)} (${s.pihak.peran.toLowerCase()}), ${fmtTanggal(s.jadwal)}: hak diberitahukan & ditandatangani; advokat ${s.advokatNama && s.advokatHadir ? `${s.advokatNama} hadir` : s.penolakanDokumenId ? "ditolak tersangka (surat pernyataan)" : "tidak ada"}; rekaman ${s.rekamanSha256 ? `ada (SHA-256 ${s.rekamanSha256.slice(0, 16)}…)` : "tidak ada"}${t.length ? `; catatan: ${t.map((y) => y.teks).join("; ")}` : ""}.`, { ukuran: 9.5 });
  }
  if (!sesi.length) w.teks("(belum ada pemeriksaan tercatat)");
  w.jarak(8);
  w.teks("III. DOKUMEN DASAR (terlampir berurutan)", { tebal: true });
  dokumen.forEach((d, i) => w.teks(`${i + 1}. ${d.jenis.nama}: ${d.judul}${d.nomorSurat ? ` — ${d.nomorSurat}` : ""}${d.tanggalDokumen ? `, ${fmtTanggal(d.tanggalDokumen)}` : ""}`, { ukuran: 9.5 }));
  for (const d of dokumen) if (d.versi[0]) await tambahkanDokumen(doc, f, d);
  await catatAudit({ aksi: "PAKET_PRAPERADILAN_DIUNDUH", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { praperadilanId: id, dokumen: dokumen.length } });
  return { isi: Buffer.from(await doc.save()), nomor: x.nomorPerkaraPn };
}

/** Putusan dicatat; bila dikabulkan → tindakan RTLS pemulihan (menunggu persetujuan); SP3 dikabulkan → perkara dibuka kembali. */
export async function catatPutusan(p: Pengguna, id: string, input: { putusan: string; tanggal: string; amar: string; dokumenId: string }) {
  const x = await db.praperadilan.findUnique({ where: { id }, include: { perkara: true } });
  if (!x) throw new GalatPraperadilan("Praperadilan tidak ditemukan");
  await wajibUbah(p, x.perkaraId);
  if (x.putusan) throw new GalatPraperadilan("Putusan sudah dicatat");
  if (!["DITOLAK", "DIKABULKAN", "GUGUR", "TIDAK_DITERIMA"].includes(input.putusan)) throw new GalatPraperadilan("Putusan tidak dikenal");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.tanggal)) throw new GalatPraperadilan("Tanggal putusan wajib diisi");
  if ((input.amar ?? "").trim().length < 10) throw new GalatPraperadilan("Ringkasan amar putusan wajib diisi");
  if (!(await db.dokumen.findFirst({ where: { id: input.dokumenId, perkaraId: x.perkaraId, status: "AKTIF", jenisKode: "PUTUSAN_PRAPERADILAN" } }))) throw new GalatPraperadilan("Lampirkan dokumen putusan praperadilan");
  await db.praperadilan.update({ where: { id }, data: { putusan: input.putusan, tanggalPutusan: tanggalWib(input.tanggal), amar: input.amar.trim(), dokumenPutusanId: input.dokumenId } });
  let tindakan = null;
  if (input.putusan === "DIKABULKAN") {
    if (x.objek === "SP3") await bukaKembali(x.perkaraId, p.id, `Putusan praperadilan ${x.nomorPerkaraPn}`);
    let tenggat = tambahHari(new Date(), 3);
    const target = (await db.perkara.findUniqueOrThrow({ where: { id: x.perkaraId } })).targetP21;
    if (target && tenggat > target) tenggat = target;
    tindakan = await buatTindakan(p, x.perkaraId, { tindakan: `[Putusan praperadilan ${x.nomorPerkaraPn}] ${PEMULIHAN[x.objek]}`, sumber: "LAINNYA", unsurIds: [], pjId: p.id, tenggat: isoTanggal(tenggat) });
  }
  await catatAudit({ aksi: "PRAPERADILAN_PUTUSAN", penggunaId: p.id, objekJenis: "Perkara", objekId: x.perkaraId, detail: { praperadilanId: id, putusan: input.putusan, tindakanPemulihan: tindakan?.id ?? null } });
  const wassidik = await db.pengguna.findMany({ where: { peran: "WASSIDIK", aktif: true } });
  await kirimNotifikasi([...(await unitDanAtasan(x.perkara.unitId)), ...wassidik.map((w) => w.id)], { jenis: "PRAPERADILAN_PUTUSAN", judul: `Putusan praperadilan: ${input.putusan.toLowerCase().replace("_", " ")} — ${x.perkara.nomorLp}`, isi: input.amar.slice(0, 200), tautan: `/perkara/${x.perkaraId}/penutupan` });
  return tindakan;
}
