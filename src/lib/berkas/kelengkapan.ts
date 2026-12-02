/**
 * B-04 Checklist kelengkapan (fase 6) + syarat kirim berkas (US-07).
 * Merah = menghalangi pengiriman; kuning = perlu perhatian; hijau = terpenuhi.
 */
import type { Dokumen, Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara, konfigurasiUntukRoom } from "../akses";
import { namaTampil } from "../perkara/tampil";
import { GalatBerkas, hitungMatriks, type Matriks, type WarnaStatus } from "./matriks";
import { evaluasiDiversi, kepatuhanDiversi, kepatuhanKeluarga, kepatuhanSesi } from "../hak/layanan";

const LABEL_FORMIL: Record<string, string> = { TTD: "tanda tangan", CAP: "cap", TANGGAL: "tanggal", NOMOR: "nomor surat" };

/** Status formil satu dokumen: merah bila ada butir wajib kosong; kuning bila tanggal/nomor masih dari OCR (belum dicocokkan). */
export function statusFormil(
  d: Pick<Dokumen, "ditandatangani" | "dicap" | "tanggalDokumen" | "nomorSurat" | "sumberTanggal" | "sumberNomor">,
  formil: string[],
) {
  const ada: Record<string, boolean> = { TTD: d.ditandatangani, CAP: d.dicap, TANGGAL: !!d.tanggalDokumen, NOMOR: !!d.nomorSurat };
  const kurang = formil.filter((f) => !ada[f]).map((f) => LABEL_FORMIL[f]);
  const belumDicocokkan = [
    ...(formil.includes("TANGGAL") && d.tanggalDokumen && d.sumberTanggal === "OCR" ? ["tanggal (dari OCR)"] : []),
    ...(formil.includes("NOMOR") && d.nomorSurat && d.sumberNomor === "OCR" ? ["nomor (dari OCR)"] : []),
  ];
  const warna: WarnaStatus = kurang.length ? "merah" : belumDicocokkan.length ? "kuning" : "hijau";
  return { warna, kurang, belumDicocokkan };
}

export type Butir = { kelompok: string; teks: string; warna: WarnaStatus; tautan?: string; manual?: { butir: string; status: string | null; catatan: string | null } };

export const STATUS_BOLEH_KIRIM = ["PENYIDIKAN", "P19"];
export const LABEL_STATUS_PERKARA: Record<string, string> = {
  PENYIDIKAN: "Penyidikan", BERKAS_DIKIRIM: "Berkas dikirim ke Penuntut Umum (Tahap I)", P19: "Dikembalikan (P-19)", P21: "Lengkap (P-21)", SELESAI_RJ: "Selesai — RJ", SP3: "Dihentikan (SP3)",
};

export async function periksaKelengkapan(perkaraId: string): Promise<{ butir: Butir[]; matriks: Matriks; bolehKirim: boolean; penghalang: string[] }> {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { unit: true } });
  const [dokumen, jenisWajib, pihak, matriks, entri, manual, p19Terbuka, jumlahPasal] = await Promise.all([
    db.dokumen.findMany({ where: { perkaraId, status: "AKTIF" }, include: { jenis: true, pihak: true }, orderBy: { dibuatPada: "asc" } }),
    db.jenisDokumen.findMany({ where: { wajibBerkas: true, aktif: true }, orderBy: [{ bagian: "asc" }, { urutan: "asc" }] }),
    db.pihak.findMany({ where: { perkaraId, peran: "TERSANGKA" }, orderBy: { urutan: "asc" } }),
    hitungMatriks(perkaraId),
    db.entriKronologis.groupBy({ by: ["jalur", "keyakinan"], where: { perkaraId }, _count: true }),
    db.checklistManual.findMany({ where: { perkaraId } }),
    db.tindakanRtls.count({ where: { perkaraId, sumber: "P19", status: { not: "SELESAI" } } }),
    db.perkaraPasal.count({ where: { perkaraId } }),
  ]);
  const tahananBebas = await db.tahanan.findMany({ where: { perkaraId, status: "HARUS_DIBEBASKAN" }, select: { nomor: true } });
  const bb = await db.barangBukti.findMany({ where: { perkaraId }, include: { kategori: true, mutasi: { where: { status: { in: ["MENUNGGU_PENERIMA", "MENUNGGU_PERSETUJUAN"] } } } } });
  const t = (b: string) => `/perkara/${perkaraId}/${b}`;
  const butir: Butir[] = [];
  const nama = (x: Parameters<typeof namaTampil>[0]) => namaTampil(x, perkara.tempusMulai);

  // 1. Dokumen wajib
  for (const j of jenisWajib) {
    const ada = dokumen.some((d) => d.jenisKode === j.kode);
    butir.push({ kelompok: "Dokumen wajib", teks: ada ? j.nama : `${j.nama} belum ada di berkas`, warna: ada ? "hijau" : "merah", tautan: ada ? undefined : t("berkas") });
  }
  for (const ts of pihak) {
    const ada = dokumen.some((d) => d.jenisKode === "BAP_TERSANGKA" && d.pihakId === ts.id);
    butir.push({ kelompok: "Dokumen wajib", teks: ada ? `BAP tersangka ${nama(ts)}` : `BAP tersangka ${nama(ts)} belum ada`, warna: ada ? "hijau" : "merah", tautan: ada ? undefined : t("berkas") });
  }

  // 2. Pasangan surat perintah ↔ berita acara (per pihak bila jenisnya menyebut pihak)
  const kunci = (kode: string, pihakId: string | null, perluPihak: boolean) => `${kode}|${perluPihak ? pihakId ?? "" : ""}`;
  const tersedia = new Set(dokumen.map((d) => kunci(d.jenisKode, d.pihakId, d.jenis.perluPihak)));
  const sudahDilaporkan = new Set<string>();
  for (const d of dokumen) {
    if (!d.jenis.pasangan) continue;
    const k = kunci(d.jenis.pasangan, d.pihakId, d.jenis.perluPihak);
    if (tersedia.has(k) || sudahDilaporkan.has(k)) continue;
    sudahDilaporkan.add(k);
    const namaPasangan = (await db.jenisDokumen.findUnique({ where: { kode: d.jenis.pasangan } }))?.nama ?? d.jenis.pasangan;
    butir.push({ kelompok: "Upaya paksa", teks: `${d.jenis.nama}${d.pihak ? ` (${nama(d.pihak)})` : ""} tanpa ${namaPasangan}`, warna: "merah", tautan: t("berkas") });
  }

  // 3. Formil tiap dokumen
  let formilHijau = 0;
  for (const d of dokumen) {
    if (!d.jenis.formil.length) continue;
    const s = statusFormil(d, d.jenis.formil);
    if (s.warna === "hijau") { formilHijau++; continue; }
    const teks = s.warna === "merah" ? `belum ada ${s.kurang.join(", ")}` : `${s.belumDicocokkan.join(", ")} belum dicocokkan dengan fisik`;
    butir.push({ kelompok: "Formil dokumen", teks: `${d.judul}: ${teks}`, warna: s.warna, tautan: t(`dokumen/${d.id}`) });
  }
  if (formilHijau) butir.push({ kelompok: "Formil dokumen", teks: `${formilHijau} dokumen lengkap formil (tanda tangan, cap, tanggal, nomor)`, warna: "hijau" });

  // 4. Pasal & matriks unsur
  if (!jumlahPasal) butir.push({ kelompok: "Pasal & unsur", teks: "Belum ada pasal yang disangkakan", warna: "merah", tautan: t("ubah") });
  if (perkara.pasalPerluDitinjau) butir.push({ kelompok: "Pasal & unsur", teks: `Pasal perlu ditinjau: ${perkara.catatanTinjau ?? "rezim KUHP berubah"}`, warna: "merah", tautan: t("ubah") });
  const kurang = matriks.total - matriks.terbukti;
  if (matriks.total) {
    butir.push({
      kelompok: "Pasal & unsur",
      teks: kurang ? `${kurang} dari ${matriks.total} unsur belum didukung ≥ 2 alat bukti` : `Semua ${matriks.total} unsur didukung ≥ 2 alat bukti`,
      warna: kurang ? "merah" : "hijau", tautan: kurang ? t("kelengkapan#matriks") : undefined,
    });
    const satuJenis = matriks.pasal.flatMap((p) => p.unsur).filter((u) => u.status === "kuning").length;
    if (satuJenis) butir.push({ kelompok: "Pasal & unsur", teks: `${satuJenis} unsur hanya didukung satu jenis alat bukti — pertimbangkan jenis lain`, warna: "kuning", tautan: t("kelengkapan#matriks") });
  }

  // 5. Kronologis (tidak menghalangi kirim)
  const jml = (f: (x: (typeof entri)[number]) => boolean) => entri.filter(f).reduce((n, x) => n + x._count, 0);
  const peristiwa = jml((x) => x.jalur === "PERISTIWA");
  const tanpaBukti = jml((x) => x.jalur === "PERISTIWA" && x.keyakinan === "BELUM_DIDUKUNG");
  const bertentangan = jml((x) => x.keyakinan === "BERTENTANGAN");
  if (!peristiwa) butir.push({ kelompok: "Kronologis", teks: "Belum ada entri kronologis peristiwa", warna: "kuning", tautan: t("kronologis") });
  if (tanpaBukti) butir.push({ kelompok: "Kronologis", teks: `${tanpaBukti} entri peristiwa belum didukung bukti`, warna: "kuning", tautan: t("kronologis?keyakinan=BELUM_DIDUKUNG") });
  if (bertentangan) butir.push({ kelompok: "Kronologis", teks: `${bertentangan} entri bertentangan`, warna: "kuning", tautan: t("kronologis?keyakinan=BERTENTANGAN") });
  if (peristiwa && !tanpaBukti && !bertentangan) butir.push({ kelompok: "Kronologis", teks: "Semua entri peristiwa didukung bukti", warna: "hijau" });

  // 6. Checklist tambahan room (RM-03) — diperiksa manual
  const konfig = perkara.unit ? await konfigurasiUntukRoom(perkara.unit) : null;
  for (const b of konfig?.konfig.checklistTambahan ?? []) {
    const m = manual.find((x) => x.butir === b);
    butir.push({
      kelompok: `Checklist ${konfig!.konfig.nama}`, teks: b,
      warna: m ? "hijau" : "merah",
      manual: { butir: b, status: m?.status ?? null, catatan: m?.catatan ?? null },
    });
  }

  // 7. Tahanan (TH-04)
  for (const th of tahananBebas) butir.push({ kelompok: "Tahanan", teks: `Tahanan T-${th.nomor} harus dibebaskan demi hukum`, warna: "merah", tautan: t("tahanan") });

  // 8. Barang bukti (BB-02, BB-03)
  for (const x of bb) {
    const tautanBb = t(`barang-bukti/${x.id}`);
    if (x.hashHasil === "TIDAK_COCOK") butir.push({ kelompok: "Barang bukti", teks: `${x.label} ${x.nama}: hash salinan forensik TIDAK COCOK`, warna: "merah", tautan: tautanBb });
    if (x.mutasi.length) butir.push({ kelompok: "Barang bukti", teks: `${x.label} ${x.nama}: serah terima belum selesai`, warna: "kuning", tautan: tautanBb });
    if (x.kategori.elektronik && !x.salinanKunci) butir.push({ kelompok: "Barang bukti", teks: `${x.label} ${x.nama}: salinan forensik tidak disimpan di sistem (hash tercatat)`, warna: "kuning", tautan: tautanBb });
  }
  if (bb.length && !butir.some((b) => b.kelompok === "Barang bukti")) butir.push({ kelompok: "Barang bukti", teks: `${bb.length} barang bukti tercatat dengan rantai penguasaan`, warna: "hijau" });

  // 9. Permintaan Ahli yang belum selesai (kuning)
  const ahliAktif = await db.permintaanAhli.findMany({ where: { perkaraId, status: { in: ["MENUNGGU_PERSETUJUAN", "DISETUJUI", "DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI"] } }, select: { id: true, nomor: true } });
  for (const a of ahliAktif) butir.push({ kelompok: "Ahli", teks: `Permintaan Ahli #${a.nomor} belum menghasilkan BAP Ahli`, warna: "kuning", tautan: t(`ahli/${a.id}`) });

  // 10. Hak para pihak (fase 13)
  const sesi = await db.sesiPemeriksaan.findMany({ where: { perkaraId, status: "SELESAI" }, include: { pihak: true } });
  for (const s of sesi) for (const x of kepatuhanSesi(s, s.pihak).filter((x) => x.kode !== "HAK"))
    butir.push({ kelompok: "Hak para pihak", teks: `Pemeriksaan #${s.nomor} (${nama(s.pihak)}): ${x.teks}`, warna: "kuning", tautan: t(`hak/${s.id}`) });
  const thKeluarga = await db.tahanan.findMany({ where: { perkaraId }, include: { tahap: { orderBy: { urutan: "asc" } }, pemberitahuan: true } });
  for (const th of thKeluarga) { const x = kepatuhanKeluarga(th); if (x) butir.push({ kelompok: "Hak para pihak", teks: `Tahanan T-${th.nomor}: ${x.teks}`, warna: x.warna, tautan: t("hak") }); }
  for (const ts of pihak) {
    if (!(await evaluasiDiversi(ts.id)).anak) continue;
    const x = kepatuhanDiversi(await db.diversi.findUnique({ where: { pihakId: ts.id } }), perkara.dibuatPada);
    if (x) butir.push({ kelompok: "Hak para pihak", teks: `${nama(ts)}: ${x.teks}`, warna: x.warna, tautan: t("hak") });
  }

  // 11. Petunjuk P-19
  if (p19Terbuka) butir.push({ kelompok: "P-19", teks: `${p19Terbuka} petunjuk P-19 belum dipenuhi`, warna: "merah", tautan: t("rtls") });

  const penghalang: string[] = [];
  if (perkara.statusPenempatan === "TRIASE" || !perkara.unitId) penghalang.push("Perkara masih di antrean triase");
  if (!STATUS_BOLEH_KIRIM.includes(perkara.status)) penghalang.push(`Status perkara: ${LABEL_STATUS_PERKARA[perkara.status] ?? perkara.status}`);
  if (!matriks.lengkap) penghalang.push(matriks.total ? "Ada unsur dengan < 2 alat bukti" : "Matriks unsur kosong");
  const merah = butir.filter((b) => b.warna === "merah").length;
  if (merah) penghalang.push(`${merah} butir checklist merah`);
  return { butir, matriks, bolehKirim: penghalang.length === 0, penghalang };
}

/** Butir checklist room diperiksa manual: TERPENUHI atau TIDAK_RELEVAN (wajib alasan). BELUM = hapus tanda. */
export async function aturChecklistManual(p: Pengguna, perkaraId: string, butir: string, status: string, catatan: string) {
  const perkara = await db.perkara.findUnique({ where: { id: perkaraId }, include: { unit: true } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "checklist" } });
    throw new GalatBerkas("Anda tidak berwenang mengubah berkas perkara ini");
  }
  const konfig = perkara.unit ? await konfigurasiUntukRoom(perkara.unit) : null;
  if (!konfig?.konfig.checklistTambahan.includes(butir)) throw new GalatBerkas("Butir checklist tidak dikenal untuk room ini");
  if (!["TERPENUHI", "TIDAK_RELEVAN", "BELUM"].includes(status)) throw new GalatBerkas("Status tidak dikenal");
  if (status === "TIDAK_RELEVAN" && catatan.trim().length < 10) throw new GalatBerkas("Jelaskan mengapa butir ini tidak relevan (min. 10 karakter)");
  if (status === "BELUM") await db.checklistManual.deleteMany({ where: { perkaraId, butir } });
  else await db.checklistManual.upsert({
    where: { perkaraId_butir: { perkaraId, butir } },
    update: { status, catatan: catatan.trim() || null, olehId: p.id },
    create: { perkaraId, butir, status, catatan: catatan.trim() || null, olehId: p.id },
  });
  await catatAudit({ aksi: "CHECKLIST_DIPERIKSA", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { butir, status, catatan } });
}
