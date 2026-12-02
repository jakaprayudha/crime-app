/** TH-03: surat permintaan perpanjangan penahanan dari templat (PDF), diisi data perkara & tahanan. Nama pihak rentan disamarkan. */
import { PDFDocument } from "pdf-lib";
import { db } from "../db";
import { jalurRoom } from "../akses";
import { fmtTanggal } from "../hukum/tanggal";
import { namaTampil } from "../perkara/tampil";
import { huruf, Penulis } from "../berkas/pdf";
import { hitungBerakhir, LABEL_JENIS_TAHANAN, LABEL_PEMBERI } from "./layanan";

export async function suratPermintaanPerpanjangan(pengajuanId: string) {
  const a = await db.pengajuanPerpanjangan.findUniqueOrThrow({
    where: { id: pengajuanId },
    include: { tahanan: { include: { pihak: true, tahap: { orderBy: { urutan: "asc" } }, perkara: { include: { unit: true, pasal: { orderBy: { urutan: "asc" }, include: { pasalVersi: { include: { pasal: { include: { uu: true } } } } } } } } } } },
  });
  const { tahanan: t } = a;
  const perkara = t.perkara;
  const batas = await db.batasPenahanan.findUniqueOrThrow({ where: { kode: a.kode } });
  const pembuat = await db.pengguna.findUnique({ where: { id: a.olehId } });
  const sprindik = await db.dokumen.findFirst({ where: { perkaraId: perkara.id, jenisKode: "SPRINDIK", status: "AKTIF" }, orderBy: { tanggalDokumen: "desc" } });
  const kop = perkara.unit ? (await jalurRoom(perkara.unit)).slice(0, 2).map((r) => r.nama.toUpperCase()) : [];
  const terakhir = t.tahap[t.tahap.length - 1];
  const mulaiBaru = new Date(terakhir.berakhir.getTime() + 1);
  const berakhirBaru = hitungBerakhir(batas.jenis, mulaiBaru, batas.hari);
  const nama = namaTampil(t.pihak, perkara.tempusMulai);
  const pasal = perkara.pasal.map((x) => `Pasal ${x.pasalVersi.pasal.nomor} ${x.pasalVersi.pasal.uu.singkatan}${x.juncto ? ` ${x.juncto}` : ""}`).join(", ");

  const doc = await PDFDocument.create();
  const w = new Penulis(doc, await huruf(doc));
  w.teks("KEPOLISIAN NEGARA REPUBLIK INDONESIA", { tebal: true });
  for (const k of kop) w.teks(k, { tebal: true });
  w.jarak(14);
  w.teks(`Nomor    : ${a.nomorSurat}`);
  w.teks("Sifat    : Segera");
  w.teks("Perihal  : Permintaan perpanjangan penahanan");
  w.teks(`Tanggal  : ${fmtTanggal(a.tanggal)}`);
  w.jarak(12);
  w.teks("Kepada Yth.");
  w.teks(a.ditujukan === "PENGADILAN" ? "Ketua Pengadilan Negeri" : "Kepala Kejaksaan / Penuntut Umum", { tebal: true });
  w.teks("di tempat");
  w.jarak(12);
  w.teks("1. Rujukan:");
  w.teks(`a. Laporan Polisi Nomor ${perkara.nomorLp} tanggal ${fmtTanggal(perkara.tanggalLp)};`, { indent: 14 });
  if (sprindik) w.teks(`b. Surat Perintah Penyidikan Nomor ${sprindik.nomorSurat ?? "-"} tanggal ${fmtTanggal(sprindik.tanggalDokumen)};`, { indent: 14 });
  w.jarak(6);
  w.teks(`2. Sehubungan dengan rujukan tersebut, bersama ini dimohon ${batas.nama.toLowerCase()} selama ${batas.hari} hari terhadap tersangka:`);
  w.teks(`Nama: ${nama}`, { indent: 14 });
  w.teks(`Perkara: ${perkara.judul}`, { indent: 14 });
  w.teks(`Disangka melanggar: ${pasal || "-"}`, { indent: 14 });
  w.jarak(6);
  w.teks("3. Riwayat penangkapan/penahanan:");
  for (const x of t.tahap) w.teks(`- ${x.nama}${x.jenisTahanan ? ` (${LABEL_JENIS_TAHANAN[x.jenisTahanan]}${x.lokasi ? `, ${x.lokasi}` : ""})` : ""}: ${fmtTanggal(x.mulai)} s.d. ${fmtTanggal(x.berakhir)}`, { indent: 14 });
  w.jarak(6);
  w.teks(`4. Perpanjangan dimohonkan untuk ${fmtTanggal(mulaiBaru)} s.d. ${fmtTanggal(berakhirBaru)} oleh ${LABEL_PEMBERI[a.ditujukan as keyof typeof LABEL_PEMBERI]}, dengan alasan:`);
  w.teks(a.alasan, { indent: 14 });
  if (batas.syaratKhusus) w.teks(`Syarat: ${batas.syaratKhusus}.`, { indent: 14 });
  w.jarak(6);
  w.teks("5. Demikian untuk menjadi maklum.");
  w.jarak(30);
  w.teks("Penyidik,", { indent: 300 });
  w.jarak(40);
  w.teks(pembuat ? `${pembuat.nama}${pembuat.pangkat ? ` — ${pembuat.pangkat}` : ""}` : "", { indent: 300, tebal: true });
  w.jarak(20);
  w.teks("Draf dari Sistem Berkas Perkara — periksa, tanda tangani, lalu unggah sebagai 'Surat permintaan perpanjangan penahanan'.", { ukuran: 8, warna: [0.4, 0.4, 0.4] });
  doc.setTitle(`Permintaan perpanjangan penahanan ${a.nomorSurat}`);
  return { isi: Buffer.from(await doc.save()), perkaraId: perkara.id, nomor: a.nomorSurat };
}
