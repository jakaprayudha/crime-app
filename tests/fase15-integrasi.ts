/**
 * Uji fase 15: lapisan integrasi instansi — mode (SIMULASI/NONAKTIF), log pertukaran data tanpa data sensitif,
 * Dukcapil (NIK), BSrE (TTE → formil), kiriman Kejaksaan/PPATK/Labfor/LPSK/Bapas, pesan masuk bertanda tangan HMAC yang
 * ditahan lalu diterapkan petugas (P-19 → RTLS, hasil Labfor → dokumen).
 */
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { simpanNik } from "../src/lib/nik";
import { unggahDokumen, unggahVersiBaru } from "../src/lib/dokumen/layanan";
import {
  abaikanPesan, kirimKeInstansi, modeInstansi, simulasikanBalasan, tandaTangan, tandaTanganiDokumen, terapkanPesan, terimaPesanMasuk, verifikasiNik,
} from "../src/lib/integrasi/layanan";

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
const pesanMasuk = (instansi: "KEJAKSAAN" | "LABFOR", isi: object, waktu = new Date().toISOString()) => { const body = JSON.stringify(isi); return { waktu, tanda: tandaTangan(instansi, waktu, body), body }; };

async function main() {
  const [penyidik, penyidik2, penyidikUm] = await Promise.all(["penyidik", "penyidik2", "penyidik-um"].map(pengguna));
  const p101 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/101/" } }, include: { pihak: true } });
  const p103 = await db.perkara.findFirstOrThrow({ where: { nomorLp: { contains: "/103/" } } });

  await uji("Mode: SIMULASI di luar produksi; NONAKTIF menolak dengan pesan menunggu API & MoU", async () => {
    assert.equal(modeInstansi("KEJAKSAAN"), "SIMULASI");
    process.env.INTEGRASI_PPATK_MODE = "NONAKTIF";
    await tolak(() => kirimKeInstansi(penyidik, p101.id, "PPATK", "PERMINTAAN_ANALISIS", null), /menunggu spesifikasi API & MoU/);
    delete process.env.INTEGRASI_PPATK_MODE;
  });

  await uji("Dukcapil: verifikasi NIK → hasil tersimpan; NIK tidak tercatat utuh di log; hak akses", async () => {
    const pelapor = p101.pihak.find((x) => x.nikTerenkripsi)!;
    const r = await verifikasiNik(penyidik, pelapor.id);
    assert.equal(r.hasil, "COCOK");
    assert.equal((await db.pihak.findUniqueOrThrow({ where: { id: pelapor.id } })).nikVerifikasiHasil, "COCOK");
    const log = await db.pesanIntegrasi.findUniqueOrThrow({ where: { id: r.pesanId } });
    assert.doesNotMatch(JSON.stringify(log.ringkasan), /3174014505900001/);
    const palsu = await db.pihak.create({ data: { perkaraId: p101.id, peran: "SAKSI", nama: "Saksi NIK palsu", urutan: 90, ...simpanNik("3174014505909999") } });
    assert.equal((await verifikasiNik(penyidik, palsu.id)).hasil, "TIDAK_DITEMUKAN");
    await tolak(() => verifikasiNik(penyidik2, pelapor.id), /tidak berwenang/);
    const tanpa = p101.pihak.find((x) => !x.nikTerenkripsi)!;
    await tolak(() => verifikasiNik(penyidik, tanpa.id), /belum memiliki NIK/);
  });

  await uji("BSrE: TTE atas SHA-256 versi terbaru → formil tanda tangan; versi baru mereset", async () => {
    const d = await unggahDokumen(penyidik, p103.id, { jenisKode: "SPRINDIK", judul: "Sprindik untuk TTE", nomorSurat: "SP.Sidik/9", tanggalDokumen: "2026-12-01" }, { nama: "s.txt", isi: Buffer.from("sprindik tte") });
    const b = await tandaTanganiDokumen(penyidik, d.dokumenId);
    assert.match(b.referensi, /^SIM-BSRE-/);
    const x = await db.dokumen.findUniqueOrThrow({ where: { id: d.dokumenId }, include: { versi: true } });
    assert.ok(x.ditandatangani && x.tteSha256 === x.versi[0].sha256);
    await tolak(() => tandaTanganiDokumen(penyidik, d.dokumenId), /sudah ditandatangani/);
    await unggahVersiBaru(penyidik, d.dokumenId, "Perbaikan nomor", { nama: "s.txt", isi: Buffer.from("sprindik tte v2") });
    assert.equal((await db.dokumen.findUniqueOrThrow({ where: { id: d.dokumenId } })).ditandatangani, false);
    await tandaTanganiDokumen(penyidik, d.dokumenId);
  });

  await uji("Kiriman: Kejaksaan (Tahap I, metadata + hash), PPATK (hanya indikasi aliran dana), Labfor, LPSK, Bapas (anak)", async () => {
    const k = await db.pengirimanBerkas.findFirstOrThrow({ where: { perkaraId: p101.id } });
    const r = await kirimKeInstansi(penyidik, p101.id, "KEJAKSAAN", "BERKAS_TAHAP_I", k.id);
    assert.equal(r.pesan.status, "TERKIRIM");
    assert.equal((r.pesan.ringkasan as { sha256: string }).sha256, k.sha256);
    await tolak(() => kirimKeInstansi(penyidik, p103.id, "PPATK", "PERMINTAAN_ANALISIS", null), /indikasi aliran dana/);
    assert.equal((await kirimKeInstansi(penyidik, p101.id, "PPATK", "PERMINTAAN_ANALISIS", null)).pesan.instansi, "PPATK");
    const bb = await db.barangBukti.findFirstOrThrow({ where: { perkaraId: p101.id } });
    await kirimKeInstansi(penyidik, p101.id, "LABFOR", "PERMINTAAN_UJI", bb.id);
    const korban = await db.pihak.findFirstOrThrow({ where: { perkaraId: p103.id, peran: "KORBAN" } });
    await kirimKeInstansi(penyidik, p103.id, "LPSK", "RUJUKAN_PERLINDUNGAN", korban.id);
    assert.equal((await db.perlindunganKorban.findUniqueOrThrow({ where: { pihakId: korban.id } })).statusLpsk, "DIAJUKAN");
    const dewasa = await db.pihak.findFirstOrThrow({ where: { perkaraId: p103.id, nama: "John Carter" } });
    await tolak(() => kirimKeInstansi(penyidik, p103.id, "BAPAS", "PERMINTAAN_LITMAS", dewasa.id), /anak/);
    await tolak(() => kirimKeInstansi(penyidikUm, p101.id, "LABFOR", "PERMINTAAN_UJI", bb.id), /tidak berwenang/);
    assert.ok(await db.auditLog.count({ where: { aksi: "INTEGRASI_KELUAR", penggunaId: penyidik.id } }) >= 5);
  });

  await uji("Pesan masuk: tanda tangan HMAC & jendela waktu diverifikasi; pesan ditahan, bukan langsung mengubah perkara", async () => {
    const isi = { jenis: "P21", nomorLp: p103.nomorLp, data: { nomorSurat: "B-21/X", tanggal: "2026-12-03" } };
    const s = pesanMasuk("KEJAKSAAN", isi);
    await tolak(() => terimaPesanMasuk("KEJAKSAAN", s.waktu, "00".repeat(32), s.body), /Tanda tangan tidak sah/);
    const lama = pesanMasuk("KEJAKSAAN", isi, new Date(Date.now() - 10 * 60_000).toISOString());
    await tolak(() => terimaPesanMasuk("KEJAKSAAN", lama.waktu, lama.tanda, lama.body), /jendela/);
    const j = pesanMasuk("KEJAKSAAN", { ...isi, jenis: "PERINTAH_HAPUS" });
    await tolak(() => terimaPesanMasuk("KEJAKSAAN", j.waktu, j.tanda, j.body), /tidak dikenal/);
    const m = await terimaPesanMasuk("KEJAKSAAN", s.waktu, s.tanda, s.body);
    assert.equal(m.status, "DITERIMA");
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: p103.id } })).status, "PENYIDIKAN", "perkara tidak berubah sebelum diterapkan");
    await tolak(() => abaikanPesan(penyidik, m.id, "x"), /min. 10/);
    await abaikanPesan(penyidik, m.id, "Perkara belum dikirim ke Kejaksaan — pesan keliru");
    await tolak(() => terapkanPesan(penyidik, m.id), /sudah diproses/);
  });

  await uji("P-19 dari Kejaksaan diterapkan petugas → tercatat seperti input manual (RTLS per petunjuk)", async () => {
    await db.perkara.update({ where: { id: p103.id }, data: { status: "BERKAS_DIKIRIM" } });
    await db.pengirimanBerkas.create({ data: { perkaraId: p103.id, ke: 1, dikirimOlehId: penyidik.id, kunciPenyimpanan: "0".repeat(64), sha256: "0".repeat(64), ukuran: 1, halaman: 1, ringkasan: {}, dikirimPada: new Date(Date.now() - 86_400_000) } });
    const s = pesanMasuk("KEJAKSAAN", { jenis: "P19", nomorLp: p103.nomorLp, data: { nomorSurat: "B-19/77", tanggal: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10), petunjuk: ["Periksa saksi ahli bahasa", "Lampirkan hasil digital forensik"] } });
    const m = await terimaPesanMasuk("KEJAKSAAN", s.waktu, s.tanda, s.body);
    assert.ok(await db.notifikasi.count({ where: { penggunaId: penyidik.id, jenis: "INTEGRASI_MASUK" } }));
    await tolak(() => terapkanPesan(penyidikUm, m.id), /tidak berwenang/);
    await terapkanPesan(penyidik, m.id);
    assert.equal((await db.perkara.findUniqueOrThrow({ where: { id: p103.id } })).status, "P19");
    assert.equal(await db.tindakanRtls.count({ where: { perkaraId: p103.id, sumber: "P19" } }), 2);
    assert.equal((await db.pesanIntegrasi.findUniqueOrThrow({ where: { id: m.id } })).status, "DITERAPKAN");
  });

  await uji("SIMULASI: balasan Labfor (bertanda tangan sah) → diterapkan menjadi dokumen hasil lab di berkas", async () => {
    const k = await db.pesanIntegrasi.findFirstOrThrow({ where: { instansi: "LABFOR", arah: "KELUAR", perkaraId: p101.id } });
    const m = await simulasikanBalasan(penyidik, k.id);
    assert.equal(m.terkaitId, k.id);
    const r = await terapkanPesan(penyidik, m.id);
    const d = await db.dokumen.findUniqueOrThrow({ where: { id: r.dokumenId! } });
    assert.equal(d.jenisKode, "HASIL_LAB");
  });

  console.log(`\n${lulus} uji lulus`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
