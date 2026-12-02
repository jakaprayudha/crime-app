-- CreateEnum
CREATE TYPE "JenisPenutupan" AS ENUM ('RJ', 'SP3');

-- CreateEnum
CREATE TYPE "StatusPenutupan" AS ENUM ('USULAN', 'DISETUJUI_KANIT', 'FINAL', 'DITOLAK');

-- CreateEnum
CREATE TYPE "ObjekPraperadilan" AS ENUM ('PENANGKAPAN', 'PENAHANAN', 'PENYITAAN', 'PENETAPAN_TERSANGKA', 'SP3', 'LAINNYA');

-- CreateEnum
CREATE TYPE "StatusKiriman" AS ENUM ('MENUNGGU', 'TERKIRIM', 'GAGAL');

-- AlterTable
ALTER TABLE "Pengguna" ADD COLUMN     "telepon" TEXT;

-- AlterTable
ALTER TABLE "Pihak" ADD COLUMN     "residivis" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Penutupan" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "jenis" "JenisPenutupan" NOT NULL,
    "status" "StatusPenutupan" NOT NULL DEFAULT 'USULAN',
    "alasan" TEXT NOT NULL,
    "rincian" TEXT,
    "dasarHukum" TEXT,
    "gelarDokumenId" TEXT NOT NULL,
    "pemohon" TEXT,
    "pertemuan" JSONB NOT NULL DEFAULT '[]',
    "kesepakatanDokumenId" TEXT,
    "pemenuhanDokumenId" TEXT,
    "pemenuhanTerverifikasi" BOOLEAN NOT NULL DEFAULT false,
    "diusulkanOlehId" TEXT NOT NULL,
    "kanitId" TEXT,
    "kanitPada" TIMESTAMP(3),
    "finalOlehId" TEXT,
    "finalPada" TIMESTAMP(3),
    "catatanKeputusan" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Penutupan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PemberitahuanPenutupan" (
    "id" TEXT NOT NULL,
    "penutupanId" TEXT NOT NULL,
    "penerima" TEXT NOT NULL,
    "pihakId" TEXT,
    "namaTujuan" TEXT NOT NULL,
    "cara" TEXT,
    "dikirimPada" TIMESTAMP(3),
    "diterimaPada" TIMESTAMP(3),
    "dokumenBuktiId" TEXT,
    "olehId" TEXT,

    CONSTRAINT "PemberitahuanPenutupan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Praperadilan" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "objek" "ObjekPraperadilan" NOT NULL,
    "pemohon" TEXT NOT NULL,
    "nomorPerkaraPn" TEXT NOT NULL,
    "pengadilan" TEXT NOT NULL,
    "kuasaHukum" TEXT NOT NULL,
    "jadwalSidang" TIMESTAMP(3)[],
    "putusan" TEXT,
    "tanggalPutusan" TIMESTAMP(3),
    "amar" TEXT,
    "dokumenPutusanId" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Praperadilan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KirimanNotifikasi" (
    "id" TEXT NOT NULL,
    "notifikasiId" TEXT NOT NULL,
    "kanal" TEXT NOT NULL,
    "tujuan" TEXT NOT NULL,
    "status" "StatusKiriman" NOT NULL DEFAULT 'MENUNGGU',
    "percobaan" INTEGER NOT NULL DEFAULT 0,
    "galat" TEXT,
    "dikirimPada" TIMESTAMP(3),
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KirimanNotifikasi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrafLuringDiterima" (
    "kunci" TEXT NOT NULL,
    "penggunaId" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "objekId" TEXT NOT NULL,
    "diterimaPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrafLuringDiterima_pkey" PRIMARY KEY ("kunci")
);

-- CreateIndex
CREATE INDEX "Penutupan_perkaraId_status_idx" ON "Penutupan"("perkaraId", "status");

-- CreateIndex
CREATE INDEX "KirimanNotifikasi_status_idx" ON "KirimanNotifikasi"("status");

-- CreateIndex
CREATE UNIQUE INDEX "KirimanNotifikasi_notifikasiId_kanal_key" ON "KirimanNotifikasi"("notifikasiId", "kanal");

-- AddForeignKey
ALTER TABLE "Penutupan" ADD CONSTRAINT "Penutupan_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PemberitahuanPenutupan" ADD CONSTRAINT "PemberitahuanPenutupan_penutupanId_fkey" FOREIGN KEY ("penutupanId") REFERENCES "Penutupan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Praperadilan" ADD CONSTRAINT "Praperadilan_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;
