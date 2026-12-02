/**
 * Uji fase 10: barang bukti — BB-01 registrasi & label, BB-02 rantai penguasaan + konfirmasi QR, BB-03 verifikasi ulang hash,
 * BB-04 status + dokumen dasar + persetujuan, BB-05 penanganan khusus. Kriteria: rantai utuh dari sita sampai Tahap II.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../src/lib/db";
import { direktoriPenyimpanan } from "../src/lib/penyimpanan";
import { unggahDokumen } from "../src/lib/dokumen/layanan";
import { ekstrakTeks, tutupOcr } from "../src/lib/dokumen/ocr";
import { deteksiJenis } from "../src/lib/dokumen/deteksi";
import { periksaKelengkapan } from "../src/lib/berkas/kelengkapan";
import { susunPdfBerkas } from "../src/lib/berkas/pdf";
import { hakBb, mutasi, pindaiBarangBukti, putuskanMutasi, registrasi, terima, verifikasiHash, verifikasiRantai } from "../src/lib/barang-bukti/layanan";

let lulus = 0;
async function uji(nama: string, fn: () => Promise<void>) {
  try {
    await fn();
    lulus++;
    console.log(`✓ ${nama}`);
  } catch (e) {
    console.log(`✗ ${nama}\n   ${(e as Error).stack?.split("\n").slice(0, 4).join("\n   ")}`);
    process.exitCode = 1;
  }
}
const tolak = async (fn: () => Promise<unknown>, pola: RegExp) => assert.rejects(fn, (e: Error) => { assert.match(e.message, pola); return true; });
const pengguna = (nrp: string) => db.pengguna.findUniqueOrThrow({ where: { nrp } });
const lokal = (d: Date) => d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");
const h = (alg: string, b: Buffer) => createHash(alg).update(b).digest("hex");
const HARI = 86_400_000;

async function main() {
  const [penyidik, penyidik2, kanit, mindik, wassidik, penyidikUm] = await Promise.all(["penyidik", "penyidik2", "kanit", "mindik", "wassidik", "penyidik-um"].map(pengguna));
  const perkara = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } } });
  const id = perkara.id;
  const dok = async (jenisKode: string, judul: string) => (await unggahDokumen(penyidik, id, { jenisKode, judul, nomorSurat: `${jenisKode}/BB`, tanggalDokumen: lokal(new Date()).slice(0, 10) }, { nama: "d.txt", isi: Buffer.from(judul) })).dokumenId;
  const baSita = await dok("BA_SITA", "BA Sita ponsel & laptop");
  const [minta, serah, musnah, tahap2] = [await dok("PERMINTAAN_PEMERIKSAAN_BB", "Permintaan Labfor"), await dok("BA_SERAH_TERIMA_BB", "BA serah terima dari Labfor"), await dok("BA_MUSNAH_BB", "BA pemusnahan"), await dok("BA_TAHAP_II", "BA Tahap II")];
  const salinan = Buffer.from("IMAGE-FORENSIK-PONSEL-" + "x".repeat(2000));
  const dasar = { nama: "Ponsel Samsung A54", kategoriKode: "ELEKTRONIK", jumlah: "1 unit", ciri: "Hitam, IMEI 356789012345678", disitaPada: lokal(new Date(Date.now() - 3600_000)), dokumenSitaId: baSita, lokasiSimpan: "Ruang BB Subdit I", hashAkuisisi: h("sha256", salinan), algoritmaHash: "SHA-256" };
  let ponsel = "";

  await uji("data: 9 kategori barang bukti; jenis dokumen BB-04 termuat", async () => {
    assert.equal(await db.kategoriBarangBukti.count(), 9);
    assert.ok((await db.kategoriBarangBukti.findUniqueOrThrow({ where: { kode: "NARKOTIKA" } })).khusus);
    assert.equal(await db.jenisDokumen.count({ where: { kode: { in: ["BA_TITIP_BB", "BA_KEMBALI_BB", "BA_MUSNAH_BB", "BA_TAHAP_II", "BA_SERAH_TERIMA_BB", "PERMINTAAN_PEMERIKSAAN_BB"] } } }), 6);
  });

  await uji("BB-01 validasi registrasi: hak, BA sita wajib, penanganan khusus, hash bukti elektronik", async () => {
    await tolak(() => registrasi(penyidik2, id, dasar), /tidak berwenang/);
    await tolak(() => registrasi(penyidik, id, { ...dasar, dokumenSitaId: minta }), /BA_SITA/);
    await tolak(() => registrasi(penyidik, id, { ...dasar, hashAkuisisi: "" }), /wajib mencantumkan nilai hash/);
    await tolak(() => registrasi(penyidik, id, { ...dasar, algoritmaHash: "MD5" }), /Panjang nilai MD5/);
    await tolak(() => registrasi(penyidik, id, dasar, { nama: "img.dd", isi: Buffer.from("berbeda") }), /tidak cocok dengan berita acara/);
    await tolak(() => registrasi(penyidik, id, { ...dasar, kategoriKode: "NARKOTIKA", hashAkuisisi: "", algoritmaHash: "" }), /penanganan khusus/);
    const ok = await hakBb(mindik, id);
    assert.ok(ok.ubah, "Mindik (gudang) boleh mengelola");
    const w = await hakBb(wassidik, id);
    assert.ok(w.perkara && !w.ubah);
    assert.equal((await hakBb(penyidikUm, id)).perkara, null);
  });

  await uji("BB-01/BB-03: registrasi bukti elektronik + salinan forensik (hash cocok), label unik, rantai diawali penyitaan", async () => {
    const bb = await registrasi(penyidik, id, dasar, { nama: "ponsel.dd", isi: salinan });
    ponsel = bb.id;
    assert.match(bb.label, /^BB-\d{6}-[A-Z0-9]{6}$/);
    const x = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel }, include: { mutasi: true } });
    assert.equal(x.pemegangId, penyidik.id);
    assert.equal(x.hashHasil, "COCOK");
    assert.equal(x.mutasi.length, 1);
    assert.equal(x.mutasi[0].tujuan, "SITA");
    assert.ok(verifikasiRantai(x.mutasi).utuh);
    const md5 = Buffer.from("salinan laptop");
    const lap = await registrasi(penyidik, id, { ...dasar, nama: "Laptop", hashAkuisisi: h("md5", md5), algoritmaHash: "MD5" }, { nama: "laptop.E01", isi: md5 });
    assert.notEqual(lap.label, bb.label);
  });

  await uji("BB-02: serah terima internal ke gudang — hanya pemegang; penerima sah; konfirmasi dengan label (QR)", async () => {
    await tolak(() => mutasi(kanit, ponsel, { tujuan: "GUDANG", keId: mindik.id }), /Hanya pemegang/);
    await tolak(() => mutasi(penyidik, ponsel, { tujuan: "GUDANG", keId: kanit.id }), /Mindik direktorat/);
    const m = await mutasi(penyidik, ponsel, { tujuan: "GUDANG", keId: mindik.id, lokasi: "Gudang BB Dittipidsiber" });
    assert.equal(m.status, "MENUNGGU_PENERIMA");
    assert.equal(await db.notifikasi.count({ where: { penggunaId: mindik.id, jenis: "BB_SERAH_TERIMA" } }), 1);
    await tolak(() => mutasi(penyidik, ponsel, { tujuan: "PENYIDIK", keId: kanit.id }), /belum selesai/);
    await tolak(() => terima(kanit, m.id, "x"), /pengguna lain/);
    await tolak(() => terima(mindik, m.id, "BB-000000-SALAH1"), /Label tidak cocok/);
    const bb = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel } });
    assert.equal(bb.pemegangId, penyidik.id, "belum berpindah sebelum dikonfirmasi");
    await terima(mindik, m.id, bb.label.toLowerCase());
    const s = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel }, include: { mutasi: true } });
    assert.equal(s.pemegangId, mindik.id);
    assert.equal(s.lokasiSimpan, "Gudang BB Dittipidsiber");
    assert.ok(s.mutasi.find((x) => x.id === m.id)!.labelDipindai);
    assert.equal(await db.auditLog.count({ where: { aksi: "BB_LABEL_TIDAK_COCOK", objekId: ponsel } }), 1);
  });

  await uji("BB-03/BB-04: kirim ke Labfor — dokumen dasar wajib, hash diperiksa ulang; kembali dengan BA + label", async () => {
    await tolak(() => mutasi(mindik, ponsel, { tujuan: "LABFOR", keLuar: "Puslabfor Polri" }), /Dokumen dasar wajib/);
    await tolak(() => mutasi(mindik, ponsel, { tujuan: "LABFOR", keLuar: "Puslabfor Polri", dokumenId: musnah }), /harus berjenis/);
    const m = await mutasi(mindik, ponsel, { tujuan: "LABFOR", keLuar: "Puslabfor Polri", dokumenId: minta });
    assert.equal(m.status, "SELESAI");
    const s = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel }, include: { mutasi: { orderBy: { urutan: "asc" } } } });
    assert.equal(s.status, "DIPERIKSA");
    assert.equal(s.pemegangLuar, "Puslabfor Polri");
    assert.equal(s.mutasi.at(-1)!.hashDiperiksa, "COCOK");
    await tolak(() => mutasi(penyidik, ponsel, { tujuan: "PENYIDIK", keId: penyidik.id, dokumenId: serah }), /label/);
    await mutasi(penyidik, ponsel, { tujuan: "PENYIDIK", keId: penyidik.id, dokumenId: serah, label: s.label });
    const k = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel }, include: { mutasi: true } });
    assert.equal(k.status, "DISITA");
    assert.equal(k.pemegangId, penyidik.id);
    assert.ok(verifikasiRantai(k.mutasi).utuh);
  });

  await uji("BB-03: salinan dirusak → hash tidak cocok, dilaporkan, pengiriman ke Ahli diblokir, checklist merah", async () => {
    const bb = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel } });
    const lokasi = path.join(direktoriPenyimpanan(), bb.salinanKunci!.slice(0, 2), bb.salinanKunci!.slice(2, 4), `${bb.salinanKunci}.bpf`);
    const asli = await readFile(lokasi);
    const rusak = Buffer.from(asli); rusak[60] ^= 0xff;
    await writeFile(lokasi, rusak);
    try {
      assert.equal((await verifikasiHash(bb, penyidik.id, "uji")).hasil, "TIDAK_COCOK");
      assert.equal(await db.notifikasi.count({ where: { penggunaId: wassidik.id, jenis: "BB_INTEGRITAS" } }), 1);
      await tolak(() => mutasi(penyidik, ponsel, { tujuan: "AHLI", keLuar: "Ahli forensik digital", dokumenId: minta }), /TIDAK COCOK/);
      assert.ok((await periksaKelengkapan(id)).butir.some((b) => b.warna === "merah" && /hash salinan forensik TIDAK COCOK/.test(b.teks)));
    } finally {
      await writeFile(lokasi, asli);
    }
    assert.equal((await verifikasiHash(bb, penyidik.id, "uji")).hasil, "COCOK");
  });

  await uji("BB-02: perubahan rantai langsung di database terdeteksi (hash berantai)", async () => {
    const m = await db.mutasiBarangBukti.findFirstOrThrow({ where: { barangBuktiId: ponsel, tujuan: "LABFOR" } });
    await db.mutasiBarangBukti.update({ where: { id: m.id }, data: { keLuar: "Lab swasta" } });
    const r = verifikasiRantai(await db.mutasiBarangBukti.findMany({ where: { barangBuktiId: ponsel } }));
    assert.equal(r.utuh, false);
    assert.ok(r.masalah.some((x) => /berubah setelah dicatat/.test(x)));
    await db.mutasiBarangBukti.update({ where: { id: m.id }, data: { keLuar: "Puslabfor Polri" } });
    assert.ok(verifikasiRantai(await db.mutasiBarangBukti.findMany({ where: { barangBuktiId: ponsel } })).utuh);
  });

  await uji("BB-04: pemusnahan wajib persetujuan atasan (bukan pengaju); setelah itu rantai tertutup", async () => {
    const bb = await registrasi(penyidik, id, { ...dasar, nama: "Kartu SIM bekas", kategoriKode: "UMUM", hashAkuisisi: "", algoritmaHash: "" });
    const m = await mutasi(penyidik, bb.id, { tujuan: "PEMUSNAHAN", dokumenId: musnah });
    assert.equal(m.status, "MENUNGGU_PERSETUJUAN");
    assert.equal((await db.barangBukti.findUniqueOrThrow({ where: { id: bb.id } })).status, "DISITA");
    await tolak(() => putuskanMutasi(penyidik, m.id, true, ""), /Hanya atasan/);
    await tolak(() => putuskanMutasi(kanit, m.id, false, "tidak"), /Alasan penolakan/);
    await putuskanMutasi(kanit, m.id, true, "");
    const s = await db.barangBukti.findUniqueOrThrow({ where: { id: bb.id }, include: { mutasi: true } });
    assert.equal(s.status, "DIMUSNAHKAN");
    assert.equal(s.mutasi.find((x) => x.id === m.id)!.disetujuiOlehId, kanit.id);
    await tolak(() => mutasi(penyidik, bb.id, { tujuan: "PENYIDIK", keId: kanit.id }), /rantai penguasaan berakhir/);
  });

  await uji("Kriteria fase 10: rantai penguasaan utuh dari sita sampai Tahap II", async () => {
    await mutasi(penyidik, ponsel, { tujuan: "KEJAKSAAN", keLuar: "Kejaksaan Negeri Jakarta Selatan", dokumenId: tahap2 });
    const s = await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel }, include: { mutasi: { orderBy: { urutan: "asc" } } } });
    assert.equal(s.status, "DISERAHKAN_TAHAP_II");
    const selesai = s.mutasi.filter((m) => m.status === "SELESAI");
    assert.deepEqual(selesai.map((m) => m.tujuan), ["SITA", "GUDANG", "LABFOR", "PENYIDIK", "KEJAKSAAN"]);
    assert.ok(verifikasiRantai(s.mutasi).utuh);
    for (let i = 1; i < selesai.length; i++) assert.equal(selesai[i].dariId ?? selesai[i].dariLuar, selesai[i - 1].keId ?? selesai[i - 1].keLuar, "pemegang bersambung");
  });

  await uji("BB-05: barang khusus (narkotika) — panduan, notifikasi, pengingat batas tindak lanjut sekali per ambang", async () => {
    const bb = await registrasi(penyidik, id, { ...dasar, nama: "Sabu", kategoriKode: "NARKOTIKA", jumlah: "12,5 gram bruto", hashAkuisisi: "", algoritmaHash: "", penangananKhusus: "Ditimbang dan disegel disaksikan tersangka; sampel 1 gram disisihkan untuk Labfor" });
    assert.equal(await db.notifikasi.count({ where: { jenis: "BB_KHUSUS", penggunaId: { in: [kanit.id, mindik.id] } } }), 2);
    const sita = (await db.barangBukti.findUniqueOrThrow({ where: { id: bb.id } })).disitaPada.getTime();
    await pindaiBarangBukti(new Date(sita + 6 * HARI));
    await pindaiBarangBukti(new Date(sita + 6 * HARI));
    assert.equal(await db.notifikasi.count({ where: { jenis: "BB_KHUSUS_BATAS", judul: { startsWith: "H-1" }, penggunaId: penyidik.id } }), 1);
    await pindaiBarangBukti(new Date(sita + 8 * HARI));
    assert.equal(await db.notifikasi.count({ where: { jenis: "BB_KHUSUS_BATAS", judul: { startsWith: "Lewat" }, penggunaId: penyidik.id } }), 1);
  });

  await uji("Berkas PDF memuat daftar barang bukti & rantai penguasaan", async () => {
    const pdf = await susunPdfBerkas(id, { olehNama: "uji" });
    const teks = (await ekstrakTeks(pdf.isi, deteksiJenis(pdf.isi, "b.pdf")!)).teks;
    const label = (await db.barangBukti.findUniqueOrThrow({ where: { id: ponsel } })).label;
    assert.match(teks, /DAFTAR BARANG BUKTI/);
    assert.ok(teks.includes(label));
    assert.match(teks, /Rantai penguasaan: utuh/);
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await tutupOcr(); await db.$disconnect(); });
