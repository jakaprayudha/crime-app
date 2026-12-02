/**
 * B-07 Ekspor berkas perkara ke satu PDF berurutan sesuai 10 bagian berkas, dengan daftar isi dan nomor halaman.
 * Setiap file dibaca lewat bacaBerkas() → hash diperiksa; file yang rusak membatalkan ekspor (GalatIntegritas).
 */
import { degrees, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { db } from "../db";
import { bacaBerkas } from "../penyimpanan";
import { BAGIAN } from "../dokumen/tampil";
import { fmtTanggal } from "../hukum/tanggal";
import { jalurRoom, teksJalur } from "../akses";
import { namaTampil } from "../perkara/tampil";
import { ekspor as eksporKronologis } from "../kronologis/layanan";
import { hitungMatriks, LABEL_ALAT_BUKTI } from "./matriks";
import { LABEL_STATUS_BB, verifikasiRantai } from "../barang-bukti/layanan";

export const A4: [number, number] = [595.28, 841.89];
export const TEPI = 56;

// Font standar PDF hanya mendukung WinAnsi; karakter lain diganti padanan ASCII.
const WINANSI_EKSTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const PENGGANTI: Record<string, string> = { "≥": ">=", "≤": "<=", "→": "->", "←": "<-", "×": "x", "✓": "v", "✗": "x", "⚠": "!", "›": ">", "\t": "    " };
export function teksAman(s: string) {
  let out = "";
  for (const c of s.replace(/\r/g, "")) {
    const k = c.codePointAt(0)!;
    if (c === "\n" || (k >= 0x20 && k <= 0x7e) || (k >= 0xa0 && k <= 0xff) || WINANSI_EKSTRA.includes(c)) out += c;
    else if (PENGGANTI[c] !== undefined) out += PENGGANTI[c];
    else if (k > 0xffff) out += ""; // emoji
    else out += "?";
  }
  return out;
}

export type Huruf = { biasa: PDFFont; tebal: PDFFont };

/** Penulis teks mengalir dengan bungkus kata dan halaman otomatis. */
export class Penulis {
  halaman!: PDFPage;
  y = 0;
  constructor(private doc: PDFDocument, private f: Huruf) { this.baru(); }
  baru() { this.halaman = this.doc.addPage(A4); this.y = A4[1] - TEPI; }
  get lebar() { return A4[0] - 2 * TEPI; }
  bungkus(teks: string, font: PDFFont, ukuran: number, lebar: number) {
    const baris: string[] = [];
    for (const par of teksAman(teks).split("\n")) {
      let kini = "";
      for (const kata of par.split(/ +/)) {
        let k = kata;
        // Kata lebih panjang dari baris (mis. hash) dipotong per karakter
        while (font.widthOfTextAtSize(k, ukuran) > lebar) {
          let n = k.length;
          while (n > 1 && font.widthOfTextAtSize(k.slice(0, n), ukuran) > lebar) n--;
          if (kini) { baris.push(kini); kini = ""; }
          baris.push(k.slice(0, n)); k = k.slice(n);
        }
        const coba = kini ? `${kini} ${k}` : k;
        if (font.widthOfTextAtSize(coba, ukuran) > lebar && kini) { baris.push(kini); kini = k; } else kini = coba;
      }
      baris.push(kini);
    }
    return baris;
  }
  teks(teks: string, o: { ukuran?: number; tebal?: boolean; indent?: number; tengah?: boolean; warna?: [number, number, number] } = {}) {
    const ukuran = o.ukuran ?? 10.5, font = o.tebal ? this.f.tebal : this.f.biasa, indent = o.indent ?? 0;
    for (const b of this.bungkus(teks, font, ukuran, this.lebar - indent)) {
      if (this.y - ukuran < TEPI) this.baru();
      this.y -= ukuran * 1.4;
      const x = o.tengah ? (A4[0] - font.widthOfTextAtSize(b, ukuran)) / 2 : TEPI + indent;
      this.halaman.drawText(b, { x, y: this.y, size: ukuran, font, color: rgb(...(o.warna ?? [0, 0, 0])) });
    }
  }
  /** Baris daftar isi: judul terbungkus + nomor halaman rata kanan. */
  daftar(judul: string, hlm: string, o: { indent?: number; tebal?: boolean } = {}) {
    const ukuran = 10.5, font = o.tebal ? this.f.tebal : this.f.biasa, indent = o.indent ?? 0;
    const baris = this.bungkus(judul, font, ukuran, this.lebar - indent - 50);
    baris.forEach((b, i) => {
      if (this.y - ukuran < TEPI) this.baru();
      this.y -= ukuran * 1.4;
      this.halaman.drawText(b, { x: TEPI + indent, y: this.y, size: ukuran, font });
      if (i === baris.length - 1 && hlm) this.halaman.drawText(hlm, { x: A4[0] - TEPI - this.f.biasa.widthOfTextAtSize(hlm, ukuran), y: this.y, size: ukuran, font: this.f.biasa });
    });
  }
  jarak(n = 8) { this.y -= n; }
}

export const huruf = async (doc: PDFDocument): Promise<Huruf> => ({ biasa: await doc.embedFont(StandardFonts.Helvetica), tebal: await doc.embedFont(StandardFonts.HelveticaBold) });

type Entri = { judul: string; tingkat: 0 | 1; mulai: number | null };

type DokumenCetak = { judul: string; nomorSurat: string | null; tanggalDokumen: Date | null; jenis: { nama: string }; versi: { kunciPenyimpanan: string; sha256: string; mime: string; namaFile: string; versi: number }[] };

/** Tambahkan versi terbaru satu dokumen ke PDF: PDF digabung, gambar ditempel, TXT dicetak, lainnya halaman keterangan + SHA-256. */
export async function tambahkanDokumen(isiDoc: PDFDocument, fIsi: Huruf, d: DokumenCetak) {
  const v = d.versi[0];
  const pengganti = (alasan: string) => {
    const w = new Penulis(isiDoc, fIsi);
    w.teks(d.judul, { ukuran: 14, tebal: true });
    w.jarak();
    for (const [k, n] of [["Jenis", d.jenis.nama], ["Nomor", d.nomorSurat ?? "-"], ["Tanggal", d.tanggalDokumen ? fmtTanggal(d.tanggalDokumen) : "-"], ["File", `${v.namaFile} (v${v.versi})`], ["SHA-256", v.sha256]] as const)
      w.teks(`${k}: ${n}`);
    w.jarak(12);
    w.teks(alasan, { warna: [0.6, 0.1, 0.1] });
  };
  const isi = await bacaBerkas(v.kunciPenyimpanan, v.sha256); // GalatIntegritas → batal
  if (v.mime === "application/pdf") {
    try {
      const src = await PDFDocument.load(isi, { ignoreEncryption: true });
      if (src.isEncrypted) throw new Error("terenkripsi");
      for (const pg of await isiDoc.copyPages(src, src.getPageIndices())) isiDoc.addPage(pg);
    } catch (e) {
      pengganti(`PDF tidak dapat digabungkan (${(e as Error).message.slice(0, 80)}). Lampirkan cetakan dokumen asli.`);
    }
  } else if (v.mime === "image/png" || v.mime === "image/jpeg") {
    const img = v.mime === "image/png" ? await isiDoc.embedPng(isi) : await isiDoc.embedJpg(isi);
    const skala = Math.min((A4[0] - 2 * 36) / img.width, (A4[1] - 2 * 36) / img.height, 1);
    const pg = isiDoc.addPage(A4);
    pg.drawImage(img, { x: (A4[0] - img.width * skala) / 2, y: (A4[1] - img.height * skala) / 2, width: img.width * skala, height: img.height * skala });
  } else if (v.mime.startsWith("text/plain")) {
    const w = new Penulis(isiDoc, fIsi);
    w.teks(d.judul, { ukuran: 12, tebal: true });
    w.jarak();
    w.teks(isi.toString("utf8"), { ukuran: 10 });
  } else {
    pengganti(`Dokumen berformat ${v.namaFile.split(".").pop()?.toUpperCase()} tidak dapat dicetak otomatis. Lampirkan cetakan dokumen asli; keasliannya dapat dicocokkan dengan nilai SHA-256 di atas.`);
  }
}

/** Ekspor bertanda air: nama & NRP pengunduh + waktu, diagonal tipis di setiap halaman (PRD: ekspor dengan watermark). */
export async function tandaAir(pdf: Buffer, teks: string) {
  const doc = await PDFDocument.load(pdf);
  const f = await doc.embedFont(StandardFonts.HelveticaBold);
  const t = teksAman(teks);
  for (const pg of doc.getPages()) {
    const { width, height } = pg.getSize();
    const ukuran = Math.min(26, (Math.hypot(width, height) * 0.8) / Math.max(1, f.widthOfTextAtSize(t, 1)));
    pg.drawText(t, { x: width * 0.12, y: height * 0.2, size: ukuran, font: f, color: rgb(0.6, 0.6, 0.6), opacity: 0.25, rotate: degrees(Math.atan2(height, width) * (180 / Math.PI)) });
    pg.drawText(t, { x: 20, y: height - 14, size: 7, font: f, color: rgb(0.45, 0.45, 0.45) });
  }
  doc.setKeywords([t]);
  return Buffer.from(await doc.save());
}

export const teksTandaAir = (p: { nama: string; nrp: string }) => `Diunduh oleh ${p.nama} (${p.nrp}) ${new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB — RAHASIA`;

export async function susunPdfBerkas(perkaraId: string, o: { olehNama: string; label?: string }) {
  const perkara = await db.perkara.findUniqueOrThrow({
    where: { id: perkaraId },
    include: { unit: true, pihak: { orderBy: { urutan: "asc" } }, pasal: { orderBy: { urutan: "asc" }, include: { pasalVersi: { include: { pasal: { include: { uu: true } } } } } } },
  });
  const dokumen = await db.dokumen.findMany({
    where: { perkaraId, status: "AKTIF" },
    include: { jenis: true, versi: { orderBy: { versi: "desc" }, take: 1 } },
    orderBy: [{ tanggalDokumen: "asc" }, { dibuatPada: "asc" }],
  });
  dokumen.sort((a, b) => a.jenis.urutan - b.jenis.urutan); // stabil: dalam satu jenis tetap urut tanggal
  const nama = (x: (typeof perkara.pihak)[number]) => namaTampil(x, perkara.tempusMulai);

  // ── 1. Isi (tanpa sampul & daftar isi) ──
  const isiDoc = await PDFDocument.create();
  const fIsi = await huruf(isiDoc);
  const entri: Entri[] = [];

  for (const [b, label] of BAGIAN) {
    if (b === "SAMPUL") continue;
    const mulaiBagian = isiDoc.getPageCount();
    const idx = entri.push({ judul: label, tingkat: 0, mulai: null }) - 1;

    if (b === "KRONOLOGIS") {
      const w = new Penulis(isiDoc, fIsi);
      const [judul, sub, ...sisa] = (await eksporKronologis(perkaraId, "naratif")).split("\n");
      w.teks(judul, { ukuran: 14, tebal: true, tengah: true });
      w.teks(sub, { tengah: true });
      w.jarak(10);
      for (const baris of sisa) {
        if (/^[IV]+\. /.test(baris)) { w.jarak(6); w.teks(baris, { tebal: true }); } else w.teks(baris);
      }
    }

    for (const d of dokumen.filter((x) => x.jenis.bagian === b)) {
      const v = d.versi[0];
      if (!v) continue;
      entri.push({ judul: `${d.judul}${d.nomorSurat ? ` — ${d.nomorSurat}` : ""}`, tingkat: 1, mulai: isiDoc.getPageCount() });
      await tambahkanDokumen(isiDoc, fIsi, d);
    }

    if (b === "BARANG_BUKTI") {
      const daftarBb = await db.barangBukti.findMany({ where: { perkaraId }, include: { kategori: true, mutasi: { where: { status: "SELESAI" }, orderBy: { urutan: "asc" } } }, orderBy: { nomor: "asc" } });
      if (daftarBb.length) {
        const nama = new Map((await db.pengguna.findMany({ where: { id: { in: daftarBb.flatMap((x) => x.mutasi.flatMap((m) => [m.dariId, m.keId])).filter((v): v is string => !!v) } } })).map((u) => [u.id, u.nama]));
        entri.push({ judul: "Daftar barang bukti & rantai penguasaan", tingkat: 1, mulai: isiDoc.getPageCount() });
        const w = new Penulis(isiDoc, fIsi);
        w.teks("DAFTAR BARANG BUKTI & RANTAI PENGUASAAN", { ukuran: 13, tebal: true, tengah: true });
        for (const x of daftarBb) {
          w.jarak(10);
          w.teks(`${x.nomor}. ${x.nama} — ${x.label}`, { tebal: true });
          w.teks(`${x.kategori.nama} · ${x.jumlah} · ${LABEL_STATUS_BB[x.status]} · disita ${fmtTanggal(x.disitaPada)} · lokasi ${x.lokasiSimpan}`, { indent: 12, ukuran: 9.5 });
          w.teks(`Ciri: ${x.ciri}`, { indent: 12, ukuran: 9.5 });
          if (x.hashAkuisisi) w.teks(`${x.algoritmaHash}: ${x.hashAkuisisi}${x.hashHasil ? ` (verifikasi terakhir: ${x.hashHasil.toLowerCase().replace("_", " ")})` : ""}`, { indent: 12, ukuran: 9 });
          const rantai = verifikasiRantai(x.mutasi);
          w.teks(`Rantai penguasaan: ${rantai.utuh ? "utuh" : "BERMASALAH — " + rantai.masalah.join("; ")}`, { indent: 12, ukuran: 9.5 });
          for (const m of x.mutasi) {
            const dari = m.dariId ? nama.get(m.dariId) : m.dariLuar;
            const ke = m.keId ? nama.get(m.keId) : m.keLuar;
            w.teks(`#${m.urutan} ${m.selesaiPada ? m.selesaiPada.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : ""}: ${dari ?? "-"} → ${ke ?? "-"} (${LABEL_STATUS_BB[m.statusSesudah]})${m.labelDipindai ? ", label dipindai" : ""}`, { indent: 24, ukuran: 9 });
          }
        }
      }
    }

    if (b === "RESUME") {
      const m = await hitungMatriks(perkaraId);
      entri.push({ judul: "Lampiran: matriks unsur × alat bukti", tingkat: 1, mulai: isiDoc.getPageCount() });
      const w = new Penulis(isiDoc, fIsi);
      w.teks("MATRIKS UNSUR × ALAT BUKTI", { ukuran: 13, tebal: true, tengah: true });
      w.teks(`${m.terbukti} dari ${m.total} unsur didukung minimal dua alat bukti`, { tengah: true });
      for (const p of m.pasal) {
        w.jarak(10);
        w.teks(`${p.label} — ${p.judul}`, { tebal: true });
        p.unsur.forEach((u, i) => {
          const aktif = u.bukti.filter((x) => x.dokumen.status === "AKTIF");
          w.teks(`${i + 1}. ${u.teks} — ${u.jumlah >= 2 ? "terbukti" : "BELUM TERBUKTI"} (${u.jumlah} alat bukti)`, { indent: 10 });
          for (const x of aktif) w.teks(`• ${LABEL_ALAT_BUKTI[x.jenis]}: ${x.dokumen.judul}${x.halaman ? `, hlm. ${x.halaman}` : ""}${x.keterangan ? ` — ${x.keterangan}` : ""}`, { indent: 26, ukuran: 9.5 });
        });
      }
    }
    if (isiDoc.getPageCount() > mulaiBagian) entri[idx].mulai = mulaiBagian;
  }

  // ── 2. Sampul + daftar isi, lalu gabungkan ──
  const akhir = await PDFDocument.create();
  const f = await huruf(akhir);
  const jalur = perkara.unit ? teksJalur(await jalurRoom(perkara.unit)) : "-";

  const sampul = new Penulis(akhir, f);
  sampul.y -= 120;
  sampul.teks("BERKAS PERKARA", { ukuran: 22, tebal: true, tengah: true });
  if (o.label) sampul.teks(o.label, { ukuran: 12, tengah: true });
  sampul.jarak(30);
  const tersangka = perkara.pihak.filter((x) => x.peran === "TERSANGKA").map(nama).join(", ") || "-";
  const pasal = perkara.pasal.map((x) => `Pasal ${x.pasalVersi.pasal.nomor} ${x.pasalVersi.pasal.uu.singkatan}${x.juncto ? ` ${x.juncto}` : ""}`).join("; ") || "-";
  for (const [k, v] of [
    ["Nomor LP", perkara.nomorLp], ["Tanggal LP", fmtTanggal(perkara.tanggalLp)], ["Perkara", perkara.judul], ["Tersangka", tersangka], ["Pasal", pasal],
    ["Tempus delicti", fmtTanggal(perkara.tempusMulai)], ["Locus delicti", `${perkara.locusAlamat}, ${perkara.locusKota}, ${perkara.locusProvinsi}`],
    ["Rezim KUHP", perkara.rezimKuhp === "PERALIHAN" ? "Peralihan (tempus sebelum 2 Januari 2026)" : "KUHP baru"], ["Unit penyidik", jalur],
  ] as const) {
    sampul.teks(`${k}`, { tebal: true, ukuran: 10 });
    sampul.teks(v, { indent: 12 });
    sampul.jarak(4);
  }
  sampul.y = TEPI + 30;
  sampul.teks(`Disusun ${new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "long", timeStyle: "short" })} WIB oleh ${o.olehNama}`, { ukuran: 9, tengah: true, warna: [0.35, 0.35, 0.35] });

  const tulisDaftar = (doc: PDFDocument, fh: Huruf, geser: number) => {
    const w = new Penulis(doc, fh);
    w.teks("DAFTAR ISI", { ukuran: 14, tebal: true, tengah: true });
    w.jarak(10);
    for (const e of entri) {
      if (e.tingkat === 0) w.jarak(4);
      w.daftar(e.judul + (e.tingkat === 0 && e.mulai === null ? " (tidak ada dokumen)" : ""), e.mulai === null ? "" : String(geser + e.mulai + 1), { indent: e.tingkat * 16, tebal: e.tingkat === 0 });
    }
  };
  // Hitung jumlah halaman daftar isi lebih dulu agar nomor halaman tepat
  const uji = await PDFDocument.create();
  tulisDaftar(uji, await huruf(uji), 0);
  const geser = 1 + uji.getPageCount();
  tulisDaftar(akhir, f, geser);
  if (akhir.getPageCount() !== geser) throw new Error("Daftar isi berubah panjang saat disusun");

  for (const pg of await akhir.copyPages(isiDoc, isiDoc.getPageIndices())) akhir.addPage(pg);

  // ── 3. Nomor halaman ──
  const total = akhir.getPageCount();
  akhir.getPages().forEach((pg, i) => {
    const teks = teksAman(`${perkara.nomorLp} — Halaman ${i + 1} dari ${total}`);
    const lebar = f.biasa.widthOfTextAtSize(teks, 8);
    const x = (pg.getWidth() - lebar) / 2;
    pg.drawRectangle({ x: x - 4, y: 12, width: lebar + 8, height: 13, color: rgb(1, 1, 1) });
    pg.drawText(teks, { x, y: 15, size: 8, font: f.biasa, color: rgb(0.2, 0.2, 0.2) });
  });
  akhir.setTitle(teksAman(`Berkas perkara ${perkara.nomorLp}`));
  akhir.setCreator("Sistem Berkas Perkara");
  akhir.setProducer("Sistem Berkas Perkara");
  return { isi: Buffer.from(await akhir.save()), halaman: total, daftar: entri.map((e) => ({ ...e, halaman: e.mulai === null ? null : geser + e.mulai + 1 })) };
}
