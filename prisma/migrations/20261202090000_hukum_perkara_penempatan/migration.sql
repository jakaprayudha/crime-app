-- Perkara contoh fase 1 tidak memiliki kolom wajib baru; dihapus (data dev/seed saja).
DELETE FROM "Perkara";

-- CreateEnum
CREATE TYPE "RezimKuhp" AS ENUM ('BARU', 'PERALIHAN');

-- CreateEnum
CREATE TYPE "StatusPenempatanPerkara" AS ENUM ('DITEMPATKAN', 'TRIASE');

-- CreateEnum
CREATE TYPE "PeranPihak" AS ENUM ('TERSANGKA', 'KORBAN', 'SAKSI', 'PELAPOR');

-- CreateEnum
CREATE TYPE "JenisPihak" AS ENUM ('ORANG', 'KORPORASI');

-- CreateEnum
CREATE TYPE "RezimPasal" AS ENUM ('LAMA', 'BARU');

-- CreateEnum
CREATE TYPE "StatusPenempatan" AS ENUM ('OTOMATIS', 'TRIASE', 'DIKONFIRMASI', 'USULAN_PELIMPAHAN', 'PELIMPAHAN_DISETUJUI', 'PELIMPAHAN_DITOLAK', 'DIGANTIKAN');

-- CreateEnum
CREATE TYPE "StatusVersi" AS ENUM ('DRAF', 'TERBIT');

-- CreateEnum
CREATE TYPE "JenisUU" AS ENUM ('KUHP', 'KHUSUS');

-- CreateEnum
CREATE TYPE "JenisSinyal" AS ENUM ('UU', 'PASAL', 'KATA_KUNCI', 'BUKTI_ELEKTRONIK', 'PIHAK_ANAK', 'KORBAN_KEKERASAN_SEKSUAL', 'PENYELENGGARA_NEGARA', 'TERSANGKA_KORPORASI', 'ALIRAN_DANA', 'KERUGIAN_MIN');

-- CreateEnum
CREATE TYPE "PeranRoomAturan" AS ENUM ('UTAMA', 'PENDUKUNG');

-- DropForeignKey
ALTER TABLE "Perkara" DROP CONSTRAINT "Perkara_unitId_fkey";

-- AlterTable
ALTER TABLE "Perkara" ADD COLUMN     "analisisTerakhir" JSONB,
ADD COLUMN     "buktiElektronikUtama" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dibuatOlehId" TEXT,
ADD COLUMN     "diubahPada" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "indikasiAliranDana" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kandidatRoomIds" TEXT[],
ADD COLUMN     "kesatuanId" TEXT NOT NULL,
ADD COLUMN     "locusAlamat" TEXT NOT NULL,
ADD COLUMN     "locusKota" TEXT NOT NULL,
ADD COLUMN     "locusProvinsi" TEXT NOT NULL,
ADD COLUMN     "nilaiKerugian" BIGINT,
ADD COLUMN     "pendukungRoomIds" TEXT[],
ADD COLUMN     "rezimKuhp" "RezimKuhp" NOT NULL,
ADD COLUMN     "statusPenempatan" "StatusPenempatanPerkara" NOT NULL,
ADD COLUMN     "tanggalLp" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "tempusMulai" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "tempusPerkiraan" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tempusSelesai" TIMESTAMP(3),
ADD COLUMN     "uraian" TEXT NOT NULL,
ALTER COLUMN "unitId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Pihak" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "peran" "PeranPihak" NOT NULL,
    "jenis" "JenisPihak" NOT NULL DEFAULT 'ORANG',
    "nama" TEXT NOT NULL,
    "nikTerenkripsi" TEXT,
    "nikHash" TEXT,
    "tanggalLahir" TIMESTAMP(3),
    "jenisKelamin" TEXT,
    "alamat" TEXT,
    "pekerjaan" TEXT,
    "penyelenggaraNegara" BOOLEAN NOT NULL DEFAULT false,
    "korbanKekerasanSeksual" BOOLEAN NOT NULL DEFAULT false,
    "disabilitas" BOOLEAN NOT NULL DEFAULT false,
    "nomorIndukBerusaha" TEXT,
    "bentukBadan" TEXT,
    "pengurusDariId" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Pihak_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerkaraPasal" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "pasalVersiId" TEXT NOT NULL,
    "pembandingVersiId" TEXT,
    "diterapkan" "RezimPasal",
    "alasanPeralihan" TEXT,
    "juncto" TEXT,

    CONSTRAINT "PerkaraPasal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Penempatan" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "setAturanId" TEXT NOT NULL,
    "status" "StatusPenempatan" NOT NULL,
    "pemicu" TEXT NOT NULL,
    "jenisUtama" TEXT,
    "roomUtamaId" TEXT,
    "unitId" TEXT,
    "unitAsalId" TEXT,
    "pendukungRoomIds" TEXT[],
    "kandidatRoomIds" TEXT[],
    "keyakinan" DOUBLE PRECISION NOT NULL,
    "skor" JSONB NOT NULL,
    "alasan" TEXT NOT NULL,
    "diputuskanOlehId" TEXT,
    "diputuskanPada" TIMESTAMP(3),
    "catatanKeputusan" TEXT,

    CONSTRAINT "Penempatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UndangUndang" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "singkatan" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "jenis" "JenisUU" NOT NULL,
    "berlakuMulai" TIMESTAMP(3) NOT NULL,
    "berlakuSampai" TIMESTAMP(3),

    CONSTRAINT "UndangUndang_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "Pasal" (
    "id" TEXT NOT NULL,
    "uuKode" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,

    CONSTRAINT "Pasal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasalVersi" (
    "id" TEXT NOT NULL,
    "pasalId" TEXT NOT NULL,
    "versi" INTEGER NOT NULL,
    "status" "StatusVersi" NOT NULL DEFAULT 'DRAF',
    "berlakuMulai" TIMESTAMP(3) NOT NULL,
    "judul" TEXT NOT NULL,
    "rumusan" TEXT NOT NULL,
    "pidanaMati" BOOLEAN NOT NULL DEFAULT false,
    "seumurHidup" BOOLEAN NOT NULL DEFAULT false,
    "penjaraMinBulan" INTEGER,
    "penjaraMaksBulan" INTEGER,
    "kategoriDendaMin" INTEGER,
    "kategoriDendaMaks" INTEGER,
    "dendaMinRupiah" BIGINT,
    "dendaMaksRupiah" BIGINT,
    "catatanAncaman" TEXT,
    "ahliSaran" TEXT[],
    "catatan" TEXT,
    "dibuatOlehId" TEXT,
    "diterbitkanOlehId" TEXT,
    "diterbitkanPada" TIMESTAMP(3),
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasalVersi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnsurPasal" (
    "id" TEXT NOT NULL,
    "versiId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "teks" TEXT NOT NULL,

    CONSTRAINT "UnsurPasal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PemetaanPasal" (
    "id" TEXT NOT NULL,
    "pasalLamaId" TEXT NOT NULL,
    "pasalBaruId" TEXT NOT NULL,
    "catatan" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PemetaanPasal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetKategoriDenda" (
    "id" TEXT NOT NULL,
    "versi" INTEGER NOT NULL,
    "status" "StatusVersi" NOT NULL DEFAULT 'DRAF',
    "berlakuMulai" TIMESTAMP(3) NOT NULL,
    "dasarHukum" TEXT NOT NULL,
    "nominal" BIGINT[],
    "dibuatOlehId" TEXT,
    "diterbitkanOlehId" TEXT,
    "diterbitkanPada" TIMESTAMP(3),

    CONSTRAINT "SetKategoriDenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetAturanPenempatan" (
    "id" TEXT NOT NULL,
    "versi" INTEGER NOT NULL,
    "status" "StatusVersi" NOT NULL DEFAULT 'DRAF',
    "berlakuMulai" TIMESTAMP(3),
    "skorCukup" INTEGER NOT NULL,
    "ambangKeyakinan" DOUBLE PRECISION NOT NULL,
    "skorPendukungMin" INTEGER NOT NULL,
    "catatan" TEXT,
    "dibuatOlehId" TEXT,
    "diterbitkanOlehId" TEXT,
    "diterbitkanPada" TIMESTAMP(3),
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SetAturanPenempatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AturanPenempatan" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "jenisSinyal" "JenisSinyal" NOT NULL,
    "nilai" TEXT NOT NULL DEFAULT '',
    "jenisRoom" TEXT NOT NULL,
    "peranRoom" "PeranRoomAturan" NOT NULL DEFAULT 'UTAMA',
    "bobot" INTEGER NOT NULL,
    "keterangan" TEXT,

    CONSTRAINT "AturanPenempatan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Pihak_perkaraId_idx" ON "Pihak"("perkaraId");

-- CreateIndex
CREATE INDEX "Pihak_nikHash_idx" ON "Pihak"("nikHash");

-- CreateIndex
CREATE UNIQUE INDEX "PerkaraPasal_perkaraId_pasalVersiId_key" ON "PerkaraPasal"("perkaraId", "pasalVersiId");

-- CreateIndex
CREATE INDEX "Penempatan_perkaraId_dibuatPada_idx" ON "Penempatan"("perkaraId", "dibuatPada");

-- CreateIndex
CREATE INDEX "Penempatan_status_idx" ON "Penempatan"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Pasal_uuKode_nomor_key" ON "Pasal"("uuKode", "nomor");

-- CreateIndex
CREATE UNIQUE INDEX "PasalVersi_pasalId_versi_key" ON "PasalVersi"("pasalId", "versi");

-- CreateIndex
CREATE UNIQUE INDEX "UnsurPasal_versiId_urutan_key" ON "UnsurPasal"("versiId", "urutan");

-- CreateIndex
CREATE UNIQUE INDEX "PemetaanPasal_pasalLamaId_pasalBaruId_key" ON "PemetaanPasal"("pasalLamaId", "pasalBaruId");

-- CreateIndex
CREATE UNIQUE INDEX "SetKategoriDenda_versi_key" ON "SetKategoriDenda"("versi");

-- CreateIndex
CREATE UNIQUE INDEX "SetAturanPenempatan_versi_key" ON "SetAturanPenempatan"("versi");

-- CreateIndex
CREATE INDEX "AturanPenempatan_setId_idx" ON "AturanPenempatan"("setId");

-- CreateIndex
CREATE INDEX "Perkara_statusPenempatan_idx" ON "Perkara"("statusPenempatan");

-- AddForeignKey
ALTER TABLE "Perkara" ADD CONSTRAINT "Perkara_kesatuanId_fkey" FOREIGN KEY ("kesatuanId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Perkara" ADD CONSTRAINT "Perkara_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Perkara" ADD CONSTRAINT "Perkara_dibuatOlehId_fkey" FOREIGN KEY ("dibuatOlehId") REFERENCES "Pengguna"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pihak" ADD CONSTRAINT "Pihak_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pihak" ADD CONSTRAINT "Pihak_pengurusDariId_fkey" FOREIGN KEY ("pengurusDariId") REFERENCES "Pihak"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerkaraPasal" ADD CONSTRAINT "PerkaraPasal_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerkaraPasal" ADD CONSTRAINT "PerkaraPasal_pasalVersiId_fkey" FOREIGN KEY ("pasalVersiId") REFERENCES "PasalVersi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerkaraPasal" ADD CONSTRAINT "PerkaraPasal_pembandingVersiId_fkey" FOREIGN KEY ("pembandingVersiId") REFERENCES "PasalVersi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Penempatan" ADD CONSTRAINT "Penempatan_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Penempatan" ADD CONSTRAINT "Penempatan_setAturanId_fkey" FOREIGN KEY ("setAturanId") REFERENCES "SetAturanPenempatan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Penempatan" ADD CONSTRAINT "Penempatan_diputuskanOlehId_fkey" FOREIGN KEY ("diputuskanOlehId") REFERENCES "Pengguna"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pasal" ADD CONSTRAINT "Pasal_uuKode_fkey" FOREIGN KEY ("uuKode") REFERENCES "UndangUndang"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasalVersi" ADD CONSTRAINT "PasalVersi_pasalId_fkey" FOREIGN KEY ("pasalId") REFERENCES "Pasal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnsurPasal" ADD CONSTRAINT "UnsurPasal_versiId_fkey" FOREIGN KEY ("versiId") REFERENCES "PasalVersi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PemetaanPasal" ADD CONSTRAINT "PemetaanPasal_pasalLamaId_fkey" FOREIGN KEY ("pasalLamaId") REFERENCES "Pasal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PemetaanPasal" ADD CONSTRAINT "PemetaanPasal_pasalBaruId_fkey" FOREIGN KEY ("pasalBaruId") REFERENCES "Pasal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AturanPenempatan" ADD CONSTRAINT "AturanPenempatan_setId_fkey" FOREIGN KEY ("setId") REFERENCES "SetAturanPenempatan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

