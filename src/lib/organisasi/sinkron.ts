/**
 * Sinkronisasi room & anggota dari data struktur organisasi dan data personel (RM-01, RM-02).
 * Tidak ada menu pembuatan room: satu-satunya jalan masuk room/anggota adalah fungsi ini.
 * Sumber data saat ini file JSON (data/organisasi); nantinya diganti API aplikasi internal (fase 15).
 */
import bcrypt from "bcryptjs";
import { z } from "zod";
import { TingkatRoom, Peran, type Prisma } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { peranDariJabatan, TINGKAT_SAH } from "./peran-dari-jabatan";
import { JENIS_SURAT, FORMAT_BAWAAN } from "../penomoran";

export const skemaKonfigurasi = z.array(
  z.object({
    kode: z.string().regex(/^[A-Z0-9_]+$/),
    nama: z.string(),
    lingkupPerkara: z.string(),
    dasarHukumKhusus: z.array(z.string()),
    ahliDefault: z.array(z.string()),
    templateKhusus: z.array(z.string()),
    checklistTambahan: z.array(z.string()),
    tenggatRtlsHari: z.number().int().positive(),
  }),
);

export const skemaStruktur = z.array(
  z.object({
    kode: z.string().regex(/^[A-Z0-9_]+(\.[A-Z0-9_]+)*$/, "kode harus huruf besar/angka dipisah titik"),
    nama: z.string().min(1),
    tingkat: z.nativeEnum(TingkatRoom),
    jenis: z.string().optional(),
  }),
);

export const skemaPersonel = z.array(
  z.object({
    nrp: z.string().min(1),
    nama: z.string().min(1),
    pangkat: z.string().nullish(),
    jabatan: z.string().min(1),
    satuan: z.string().nullish(), /// kode room
    peran: z.nativeEnum(Peran).optional(), /// pengecualian eksplisit; biasanya diturunkan dari jabatan
  }),
);

export type DataOrganisasi = {
  konfigurasi: z.infer<typeof skemaKonfigurasi>;
  struktur: z.infer<typeof skemaStruktur>;
  personel: z.infer<typeof skemaPersonel>;
};

const URUTAN_TINGKAT: TingkatRoom[] = ["KESATUAN", "DIREKTORAT", "SUBDIT", "UNIT"];

export type HasilSinkron = {
  room: { baru: number; diubah: number; dinonaktifkan: number };
  personel: { baru: number; diubah: number; dipindah: number; dinonaktifkan: number };
  konfigurasi: { baru: number; versiBaru: number };
  peringatan: string[];
};

/** Memvalidasi struktur: induk ada, tingkat berurutan, jenis dikenal. Melempar galat bila tidak sah. */
function validasiStruktur(data: DataOrganisasi) {
  const kode = new Set<string>();
  const jenis = new Set(data.konfigurasi.map((k) => k.kode));
  const tingkat = new Map<string, TingkatRoom>();
  for (const r of data.struktur) {
    if (kode.has(r.kode)) throw new Error(`Kode room ganda: ${r.kode}`);
    kode.add(r.kode);
    tingkat.set(r.kode, r.tingkat);
  }
  for (const r of data.struktur) {
    const induk = r.kode.includes(".") ? r.kode.slice(0, r.kode.lastIndexOf(".")) : null;
    if (r.tingkat === "KESATUAN") {
      if (induk) throw new Error(`KESATUAN harus di puncak: ${r.kode}`);
      continue;
    }
    if (!induk || !tingkat.has(induk)) throw new Error(`Induk room ${r.kode} tidak ditemukan`);
    const selisih = URUTAN_TINGKAT.indexOf(r.tingkat) - URUTAN_TINGKAT.indexOf(tingkat.get(induk)!);
    if (selisih !== 1) throw new Error(`Tingkat ${r.kode} (${r.tingkat}) tidak sesuai induknya (${tingkat.get(induk)})`);
    if (r.jenis && !jenis.has(r.jenis)) throw new Error(`Jenis room tidak dikenal: ${r.jenis} (${r.kode})`);
  }
}

const samaArr = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function sinkronOrganisasi(data: DataOrganisasi): Promise<HasilSinkron> {
  validasiStruktur(data);
  const hasil: HasilSinkron = {
    room: { baru: 0, diubah: 0, dinonaktifkan: 0 },
    personel: { baru: 0, diubah: 0, dipindah: 0, dinonaktifkan: 0 },
    konfigurasi: { baru: 0, versiBaru: 0 },
    peringatan: [],
  };
  const jejak: Prisma.InputJsonValue[] = [];
  const sandiAwal =
    process.env.NODE_ENV === "production"
      ? "!" // tidak bisa dipakai login; akun diaktifkan lewat jalur resmi (SSO/aktivasi) — lihat README
      : await bcrypt.hash(process.env.SEED_PASSWORD ?? "Rahasia#2026Dev", 12);

  await db.$transaction(
    async (tx) => {
      // 1. Konfigurasi per jenis room (versi naik bila isinya berubah)
      for (const k of data.konfigurasi) {
        const lama = await tx.konfigurasiJenisRoom.findUnique({ where: { kode: k.kode } });
        if (!lama) {
          await tx.konfigurasiJenisRoom.create({ data: k });
          hasil.konfigurasi.baru++;
        } else {
          const berubah =
            lama.nama !== k.nama ||
            lama.lingkupPerkara !== k.lingkupPerkara ||
            lama.tenggatRtlsHari !== k.tenggatRtlsHari ||
            !samaArr(lama.dasarHukumKhusus, k.dasarHukumKhusus) ||
            !samaArr(lama.ahliDefault, k.ahliDefault) ||
            !samaArr(lama.templateKhusus, k.templateKhusus) ||
            !samaArr(lama.checklistTambahan, k.checklistTambahan);
          if (berubah) {
            await tx.konfigurasiJenisRoom.update({
              where: { kode: k.kode },
              data: { ...k, versi: lama.versi + 1, berlakuMulai: new Date() },
            });
            hasil.konfigurasi.versiBaru++;
          }
        }
      }

      // 2. Room — diurutkan dari induk ke anak
      const idPerKode = new Map<string, string>();
      const urut = [...data.struktur].sort((a, b) => a.kode.split(".").length - b.kode.split(".").length);
      for (const r of urut) {
        const indukKode = r.kode.includes(".") ? r.kode.slice(0, r.kode.lastIndexOf(".")) : null;
        const isi = {
          nama: r.nama,
          tingkat: r.tingkat,
          jenisKode: r.jenis ?? null,
          indukId: indukKode ? idPerKode.get(indukKode)! : null,
          aktif: true,
        };
        const lama = await tx.room.findUnique({ where: { kode: r.kode } });
        if (!lama) {
          const baru = await tx.room.create({ data: { kode: r.kode, ...isi } });
          idPerKode.set(r.kode, baru.id);
          hasil.room.baru++;
          jejak.push({ aksi: "ROOM_DIBUAT", kode: r.kode });
        } else {
          idPerKode.set(r.kode, lama.id);
          const berubah =
            lama.nama !== isi.nama || lama.tingkat !== isi.tingkat || lama.jenisKode !== isi.jenisKode ||
            lama.indukId !== isi.indukId || !lama.aktif;
          if (berubah) {
            await tx.room.update({ where: { id: lama.id }, data: isi });
            hasil.room.diubah++;
            jejak.push({ aksi: "ROOM_DIUBAH", kode: r.kode });
          }
        }
      }
      const nonaktif = await tx.room.updateMany({
        where: { kode: { notIn: [...idPerKode.keys()] }, aktif: true },
        data: { aktif: false },
      });
      hasil.room.dinonaktifkan = nonaktif.count;

      // 3. Format penomoran surat bawaan untuk setiap direktorat (RM-08)
      for (const r of data.struktur.filter((x) => x.tingkat === "DIREKTORAT")) {
        await tx.formatNomorSurat.createMany({
          data: JENIS_SURAT.map((j) => ({ direktoratId: idPerKode.get(r.kode)!, jenisSurat: j.kode, format: FORMAT_BAWAAN(j.kode) })),
          skipDuplicates: true,
        });
      }

      // 4. Personel → anggota room
      const tingkatPerKode = new Map(data.struktur.map((r) => [r.kode, r.tingkat]));
      const nrpTerlihat = new Set<string>();
      for (const p of data.personel) {
        const peran = p.peran ?? peranDariJabatan(p.jabatan);
        if (!peran) {
          hasil.peringatan.push(`${p.nrp}: jabatan "${p.jabatan}" tidak dipetakan ke peran — dilewati`);
          continue;
        }
        let roomId: string | null = null;
        if (peran !== "WASSIDIK") {
          if (!p.satuan || !idPerKode.has(p.satuan)) {
            hasil.peringatan.push(`${p.nrp}: satuan "${p.satuan}" tidak ada di struktur — dilewati`);
            continue;
          }
          const sah = TINGKAT_SAH[peran];
          if (sah && !sah.includes(tingkatPerKode.get(p.satuan)!)) {
            hasil.peringatan.push(`${p.nrp}: ${peran} tidak boleh di tingkat ${tingkatPerKode.get(p.satuan)} (${p.satuan}) — dilewati`);
            continue;
          }
          roomId = idPerKode.get(p.satuan)!;
        }
        nrpTerlihat.add(p.nrp);
        const isi = { nama: p.nama, pangkat: p.pangkat ?? null, jabatan: p.jabatan, peran, roomId, sumber: "PERSONEL" as const, aktif: true };
        const lama = await tx.pengguna.findUnique({ where: { nrp: p.nrp } });
        if (!lama) {
          await tx.pengguna.create({ data: { nrp: p.nrp, kataSandiHash: sandiAwal, ...isi } });
          hasil.personel.baru++;
          jejak.push({ aksi: "PERSONEL_DITAMBAHKAN", nrp: p.nrp, satuan: p.satuan ?? null, peran });
          continue;
        }
        const pindah = lama.roomId !== roomId || lama.peran !== peran;
        const berubah = pindah || lama.nama !== isi.nama || lama.pangkat !== isi.pangkat || lama.jabatan !== isi.jabatan || !lama.aktif || lama.sumber !== "PERSONEL";
        if (!berubah) continue;
        await tx.pengguna.update({ where: { id: lama.id }, data: isi });
        if (pindah) {
          // Hak akses berubah → paksa login ulang
          await tx.sesi.deleteMany({ where: { penggunaId: lama.id } });
          hasil.personel.dipindah++;
          jejak.push({ aksi: "PERSONEL_DIPINDAH", nrp: p.nrp, dariPeran: lama.peran, kePeran: peran, satuan: p.satuan ?? null });
        } else hasil.personel.diubah++;
      }

      // Personel yang hilang dari data → nonaktif (akun MANUAL tidak disentuh)
      const hilang = await tx.pengguna.findMany({
        where: { sumber: "PERSONEL", aktif: true, nrp: { notIn: [...nrpTerlihat] } },
        select: { id: true, nrp: true },
      });
      for (const h of hilang) {
        await tx.pengguna.update({ where: { id: h.id }, data: { aktif: false } });
        await tx.sesi.deleteMany({ where: { penggunaId: h.id } });
        jejak.push({ aksi: "PERSONEL_DINONAKTIFKAN", nrp: h.nrp });
      }
      hasil.personel.dinonaktifkan = hilang.length;
    },
    { timeout: 60_000 },
  );

  await catatAudit({
    aksi: "SINKRON_ORGANISASI",
    objekJenis: "Organisasi",
    detail: { ringkasan: { room: hasil.room, personel: hasil.personel, konfigurasi: hasil.konfigurasi }, peringatan: hasil.peringatan, perubahan: jejak.slice(0, 500) },
  });
  return hasil;
}
