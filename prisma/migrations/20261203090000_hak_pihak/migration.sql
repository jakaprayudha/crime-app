-- CreateEnum
CREATE TYPE "StatusSesiPemeriksaan" AS ENUM ('DIJADWALKAN', 'SELESAI', 'BATAL');

-- AlterTable
ALTER TABLE "Pihak" ADD COLUMN     "bahasaDipakai" TEXT,
ADD COLUMN     "rentanManual" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SesiPemeriksaan" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "pihakId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "jadwal" TIMESTAMP(3) NOT NULL,
    "lokasi" TEXT NOT NULL,
    "pemeriksaId" TEXT NOT NULL,
    "status" "StatusSesiPemeriksaan" NOT NULL DEFAULT 'DIJADWALKAN',
    "hakDiberitahukan" TEXT[],
    "hakDokumenId" TEXT,
    "advokatNama" TEXT,
    "advokatNomor" TEXT,
    "advokatHadir" BOOLEAN NOT NULL DEFAULT false,
    "penolakanDokumenId" TEXT,
    "pendamping" JSONB NOT NULL DEFAULT '[]',
    "rekamanKunci" TEXT,
    "rekamanSha256" TEXT,
    "rekamanNama" TEXT,
    "rekamanMime" TEXT,
    "rekamanUkuran" BIGINT,
    "rekamanLokasi" TEXT,
    "bapDokumenId" TEXT,
    "selesaiPada" TIMESTAMP(3),
    "catatan" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SesiPemeriksaan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PemberitahuanKeluarga" (
    "id" TEXT NOT NULL,
    "tahananId" TEXT NOT NULL,
    "waktu" TIMESTAMP(3) NOT NULL,
    "cara" TEXT NOT NULL,
    "penerima" TEXT NOT NULL,
    "hubungan" TEXT NOT NULL,
    "dokumenId" TEXT,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PemberitahuanKeluarga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerlindunganKorban" (
    "id" TEXT NOT NULL,
    "pihakId" TEXT NOT NULL,
    "rujukLpskPada" TIMESTAMP(3),
    "nomorSuratLpsk" TEXT,
    "statusLpsk" TEXT,
    "restitusiDiajukan" BOOLEAN NOT NULL DEFAULT false,
    "nilaiRestitusi" BIGINT,
    "catatan" TEXT,
    "olehId" TEXT NOT NULL,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PerlindunganKorban_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Diversi" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "pihakId" TEXT NOT NULL,
    "wajib" BOOLEAN NOT NULL,
    "alasanTidakWajib" TEXT,
    "dimulaiPada" TIMESTAMP(3),
    "hasil" TEXT,
    "selesaiPada" TIMESTAMP(3),
    "dokumenId" TEXT,
    "catatan" TEXT,
    "olehId" TEXT NOT NULL,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Diversi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SesiPemeriksaan_status_selesaiPada_idx" ON "SesiPemeriksaan"("status", "selesaiPada");

-- CreateIndex
CREATE UNIQUE INDEX "SesiPemeriksaan_perkaraId_nomor_key" ON "SesiPemeriksaan"("perkaraId", "nomor");

-- CreateIndex
CREATE UNIQUE INDEX "PerlindunganKorban_pihakId_key" ON "PerlindunganKorban"("pihakId");

-- CreateIndex
CREATE UNIQUE INDEX "Diversi_pihakId_key" ON "Diversi"("pihakId");

-- AddForeignKey
ALTER TABLE "SesiPemeriksaan" ADD CONSTRAINT "SesiPemeriksaan_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesiPemeriksaan" ADD CONSTRAINT "SesiPemeriksaan_pihakId_fkey" FOREIGN KEY ("pihakId") REFERENCES "Pihak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PemberitahuanKeluarga" ADD CONSTRAINT "PemberitahuanKeluarga_tahananId_fkey" FOREIGN KEY ("tahananId") REFERENCES "Tahanan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerlindunganKorban" ADD CONSTRAINT "PerlindunganKorban_pihakId_fkey" FOREIGN KEY ("pihakId") REFERENCES "Pihak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diversi" ADD CONSTRAINT "Diversi_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

