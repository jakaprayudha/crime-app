/**
 * B-09: draf resume otomatis dari data perkara, kronologis, dan matriks unsur (analisis yuridis per unsur).
 * Draf wajib ditinjau/diedit penyidik; "Finalkan" menghasilkan PDF yang masuk berkas sebagai Resume penyidik.
 */
import { PDFDocument } from "pdf-lib";
import type { Pengguna } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { bolehUbahPerkara } from "../akses";
import { fmtTanggal } from "../hukum/tanggal";
import { namaTampil } from "../perkara/tampil";
import { ekspor } from "../kronologis/layanan";
import { hitungMatriks, LABEL_ALAT_BUKTI } from "../berkas/matriks";
import { huruf, Penulis } from "../berkas/pdf";
import { unggahDokumen } from "../dokumen/layanan";
import { LABEL_STATUS_BB } from "../barang-bukti/layanan";

export const PENANDA_DRAF = "DRAF OTOMATIS — wajib ditinjau, dilengkapi, dan disetujui penyidik sebelum difinalkan";

export async function susunDrafResume(perkaraId: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId }, include: { pihak: { orderBy: { urutan: "asc" } } } });
  const [m, naratif, sprindik, bb, tahanan, ahli] = await Promise.all([
    hitungMatriks(perkaraId),
    ekspor(perkaraId, "naratif"),
    db.dokumen.findFirst({ where: { perkaraId, jenisKode: "SPRINDIK", status: "AKTIF" }, orderBy: { tanggalDokumen: "desc" } }),
    db.barangBukti.findMany({ where: { perkaraId }, orderBy: { nomor: "asc" } }),
    db.tahanan.findMany({ where: { perkaraId }, include: { pihak: true, tahap: { orderBy: { urutan: "asc" } } } }),
    db.pertanyaanAhli.findMany({ where: { permintaan: { perkaraId, status: "BAP_SELESAI" } }, include: { unsur: true, permintaan: { include: { ahli: true } } } }),
  ]);
  const nama = (x: (typeof perkara.pihak)[number]) => namaTampil(x, perkara.tempusMulai);
  const tersangka = perkara.pihak.filter((x) => x.peran === "TERSANGKA");
  const fakta = naratif.split("\n").slice(3).join("\n");
  const baris: string[] = [
    `RESUME — ${PENANDA_DRAF}`, "",
    `Perkara: ${perkara.judul}`, `Laporan Polisi: ${perkara.nomorLp} tanggal ${fmtTanggal(perkara.tanggalLp)}`,
    sprindik ? `Surat Perintah Penyidikan: ${sprindik.nomorSurat ?? "-"} tanggal ${fmtTanggal(sprindik.tanggalDokumen)}` : "Surat Perintah Penyidikan: (belum ada di berkas)",
    `Tersangka: ${tersangka.map(nama).join(", ") || "(belum ditetapkan)"}`, `Tempus/locus: ${fmtTanggal(perkara.tempusMulai)}, ${perkara.locusAlamat}, ${perkara.locusKota}`, "",
    "I. FAKTA-FAKTA (dari kronologis)", fakta.trim() || "(kronologis belum diisi)", "",
    "II. PEMBAHASAN — ANALISIS YURIDIS PER UNSUR",
  ];
  for (const ps of m.pasal) {
    baris.push("", `${ps.label} — ${ps.judul}`);
    ps.unsur.forEach((u, i) => {
      const aktif = u.bukti.filter((b) => b.dokumen.status === "AKTIF");
      baris.push(`${i + 1}. Unsur "${u.teks}": ${u.jumlah >= 2 ? "TERPENUHI" : "BELUM TERBUKTI"} (${u.jumlah} alat bukti).`);
      for (const b of aktif) baris.push(`   - ${LABEL_ALAT_BUKTI[b.jenis]}: ${b.dokumen.judul}${b.halaman ? `, hlm. ${b.halaman}` : ""}${b.keterangan ? ` — ${b.keterangan}` : ""}`);
      for (const q of ahli.filter((q) => q.unsur.some((x) => x.unsurId === u.id) && q.jawaban)) baris.push(`   - Pendapat Ahli ${q.permintaan.ahli.nama}: ${q.jawaban}`);
      baris.push("   Analisis penyidik: [lengkapi uraian bagaimana fakta memenuhi unsur ini]");
    });
  }
  baris.push("", "III. BARANG BUKTI", ...(bb.length ? bb.map((x) => `${x.nomor}. ${x.nama} (${x.jumlah}) — ${LABEL_STATUS_BB[x.status]}, label ${x.label}`) : ["(tidak ada)"]));
  baris.push("", "IV. PENAHANAN", ...(tahanan.length ? tahanan.map((t) => `${nama(t.pihak)}: ${t.tahap.map((x) => `${x.nama} ${fmtTanggal(x.mulai)}–${fmtTanggal(x.berakhir)}`).join("; ")}; status ${t.status.toLowerCase().replace(/_/g, " ")}`) : ["(tidak ditahan)"]));
  baris.push("", "V. KESIMPULAN", `${m.terbukti} dari ${m.total} unsur telah didukung minimal dua alat bukti. [Penyidik menyimpulkan apakah perbuatan tersangka memenuhi pasal yang disangkakan.]`);
  return baris.join("\n");
}

async function wajibUbah(p: Pengguna, perkaraId: string) {
  const perkara = await db.perkara.findUniqueOrThrow({ where: { id: perkaraId } });
  if (!(await bolehUbahPerkara(p, perkara))) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { aksi: "resume" } });
    throw new Error("Anda tidak berwenang menyusun resume perkara ini");
  }
}

export async function simpanDraf(p: Pengguna, perkaraId: string, isi: string | null) {
  await wajibUbah(p, perkaraId);
  const teks = isi ?? (await susunDrafResume(perkaraId));
  if (teks.trim().length < 50) throw new Error("Isi resume terlalu pendek");
  const versi = ((await db.drafResume.aggregate({ where: { perkaraId }, _max: { versi: true } }))._max.versi ?? 0) + 1;
  const d = await db.drafResume.create({ data: { perkaraId, versi, isi: teks, otomatis: isi === null, dibuatOlehId: p.id } });
  await catatAudit({ aksi: isi === null ? "RESUME_DRAF_OTOMATIS" : "RESUME_DRAF_DIUBAH", penggunaId: p.id, objekJenis: "Perkara", objekId: perkaraId, detail: { versi } });
  return d;
}

/** Finalkan: draf otomatis yang belum diedit tidak boleh langsung difinalkan; penanda draf harus dihapus penyidik. */
export async function finalkanResume(p: Pengguna, drafId: string) {
  const d = await db.drafResume.findUnique({ where: { id: drafId } });
  if (!d) throw new Error("Draf tidak ditemukan");
  await wajibUbah(p, d.perkaraId);
  if (d.final) throw new Error("Draf ini sudah difinalkan");
  if (d.otomatis) throw new Error("Draf otomatis harus ditinjau dan disimpan ulang oleh penyidik sebelum difinalkan");
  if (d.isi.includes(PENANDA_DRAF) || d.isi.includes("[lengkapi") || d.isi.includes("[Penyidik menyimpulkan")) throw new Error("Masih ada penanda draf/bagian yang belum dilengkapi — hapus penanda dan lengkapi analisis");
  const doc = await PDFDocument.create();
  const w = new Penulis(doc, await huruf(doc));
  const [judul, ...sisa] = d.isi.split("\n");
  w.teks(judul, { ukuran: 13, tebal: true, tengah: true });
  w.jarak(8);
  for (const b of sisa) {
    if (/^(I|II|III|IV|V|VI)\. /.test(b)) { w.jarak(6); w.teks(b, { tebal: true }); } else w.teks(b, { ukuran: 10 });
  }
  const r = await unggahDokumen(p, d.perkaraId, { jenisKode: "RESUME", judul: `Resume penyidik (versi ${d.versi})` }, { nama: `resume-v${d.versi}.pdf`, isi: Buffer.from(await doc.save()) });
  await db.drafResume.update({ where: { id: drafId }, data: { final: true, dokumenId: r.dokumenId } });
  await catatAudit({ aksi: "RESUME_DIFINALKAN", penggunaId: p.id, objekJenis: "Perkara", objekId: d.perkaraId, detail: { versi: d.versi, dokumenId: r.dokumenId } });
  return r;
}
