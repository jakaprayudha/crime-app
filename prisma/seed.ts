/**
 * Data contoh untuk pengembangan. Kata sandi semua akun: SEED_PASSWORD (default "Rahasia#2026Dev").
 * Room & personel lewat sinkronisasi organisasi; perkara lewat layanan perkara + mesin penempatan
 * (persis seperti input pengguna — tidak ada unit yang disetel langsung).
 */
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { sinkronOrganisasi } from "../src/lib/organisasi/sinkron";
import { bacaDataOrganisasiDariFile } from "../src/lib/organisasi/sumber-file";
import { muatDataHukum } from "../src/lib/hukum/muat";
import { buatPerkara } from "../src/lib/perkara/simpan";
import { CONTOH_PERKARA } from "./contoh-perkara";
import { muatJenisDokumen } from "../src/lib/dokumen/muat";
import { muatBatasPenahanan } from "../src/lib/tahanan/muat";
import { muatKategoriBb } from "../src/lib/barang-bukti/muat";
import { muatBidangAhli } from "../src/lib/ahli/muat";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Seed contoh tidak boleh dijalankan di produksi");
  const hasil = await sinkronOrganisasi(await bacaDataOrganisasiDariFile());
  console.log("Sinkron organisasi:", JSON.stringify({ room: hasil.room, personel: hasil.personel }), hasil.peringatan);
  console.log("Data hukum:", await muatDataHukum());
  console.log("Jenis dokumen:", await muatJenisDokumen());
  console.log("Batas penahanan:", await muatBatasPenahanan());
  console.log("Kategori barang bukti:", await muatKategoriBb());
  console.log("Bidang Ahli:", await muatBidangAhli());

  const hash = await bcrypt.hash(process.env.SEED_PASSWORD ?? "Rahasia#2026Dev", 12);
  const manual = [
    { nrp: "ahli", nama: "Dr. Andi Wijaya", jabatan: "Ahli Forensik Digital (eksternal)", peran: "AHLI" as const },
    { nrp: "tim-hukum", nama: "Fajar Nugroho", pangkat: "KOMPOL", jabatan: "Tim Hukum Divkum", peran: "PENGELOLA_ATURAN" as const },
  ];
  for (const m of manual) await db.pengguna.upsert({ where: { nrp: m.nrp }, update: m, create: { ...m, kataSandiHash: hash, sumber: "MANUAL" } });
  // Direktori Ahli contoh (fase 11) — akun portal "ahli" ditautkan ke Ahli pertama
  const akunAhli = await db.pengguna.findUnique({ where: { nrp: "ahli" } });
  const pembuat = await db.pengguna.findUniqueOrThrow({ where: { nrp: "mindik" } });
  for (const a of [
    { nama: "Dr. Andi Wijaya", bidang: ["FORENSIK_DIGITAL"], instansi: "Universitas Indonesia", sertifikasi: "CHFI, sertifikat Ahli forensik digital", berlakuSampai: new Date("2028-12-31"), penggunaId: akunAhli?.id ?? null },
    { nama: "Prof. Sri Rahayu", bidang: ["BAHASA"], instansi: "Badan Bahasa Kemendikdasmen", sertifikasi: "Ahli linguistik forensik", berlakuSampai: new Date("2027-06-30"), penggunaId: null },
    { nama: "Dr. Bambang Setiadi", bidang: ["AKUNTAN_FORENSIK"], instansi: "BPKP", sertifikasi: "CFrA", berlakuSampai: new Date("2026-06-30"), penggunaId: null },
    { nama: "Dr. Maya Kartika", bidang: ["HUKUM_PIDANA"], instansi: "Universitas Gadjah Mada", sertifikasi: null, berlakuSampai: null, penggunaId: null },
  ]) {
    if (!(await db.ahli.findFirst({ where: { nama: a.nama } }))) await db.ahli.create({ data: { ...a, dibuatOlehId: pembuat.id } });
  }

  for (const c of CONTOH_PERKARA) {
    if (await db.perkara.findUnique({ where: { nomorLp: c.input.nomorLp } })) continue;
    const pembuat = await db.pengguna.findUniqueOrThrow({ where: { nrp: c.pembuat } });
    const pasal = await Promise.all(
      c.pasal.map(async ([uu, nomor, ext]) => ({ pasalId: (await db.pasal.findUniqueOrThrow({ where: { uuKode_nomor: { uuKode: uu, nomor } } })).id, ...ext })),
    );
    const r = await buatPerkara(pembuat, { ...c.input, pasal });
    console.log(`${c.input.nomorLp.split("/")[2]} → ${r.penempatan.status} ${r.penempatan.jalur ?? ""}`);
  }
}

main().finally(() => db.$disconnect());
