-- CreateEnum
CREATE TYPE "StatusPesanIntegrasi" AS ENUM ('MENUNGGU', 'TERKIRIM', 'GAGAL', 'DITERIMA', 'DITERAPKAN', 'DIABAIKAN');

-- AlterTable
ALTER TABLE "Dokumen" ADD COLUMN     "tteOlehId" TEXT,
ADD COLUMN     "ttePada" TIMESTAMP(3),
ADD COLUMN     "tteReferensi" TEXT,
ADD COLUMN     "tteSha256" TEXT;

-- AlterTable
ALTER TABLE "Pihak" ADD COLUMN     "nikVerifikasiHasil" TEXT,
ADD COLUMN     "nikVerifikasiPada" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PesanIntegrasi" (
    "id" TEXT NOT NULL,
    "instansi" TEXT NOT NULL,
    "arah" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "perkaraId" TEXT,
    "objekId" TEXT,
    "ringkasan" JSONB NOT NULL,
    "status" "StatusPesanIntegrasi" NOT NULL,
    "referensiLuar" TEXT,
    "balasan" JSONB,
    "percobaan" INTEGER NOT NULL DEFAULT 0,
    "galat" TEXT,
    "terkaitId" TEXT,
    "olehId" TEXT,
    "diterapkanOlehId" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PesanIntegrasi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PesanIntegrasi_instansi_status_idx" ON "PesanIntegrasi"("instansi", "status");

-- CreateIndex
CREATE INDEX "PesanIntegrasi_perkaraId_idx" ON "PesanIntegrasi"("perkaraId");

-- AddForeignKey
ALTER TABLE "PesanIntegrasi" ADD CONSTRAINT "PesanIntegrasi_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE SET NULL ON UPDATE CASCADE;
