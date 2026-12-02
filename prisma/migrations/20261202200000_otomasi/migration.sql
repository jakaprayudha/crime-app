-- CreateEnum
CREATE TYPE "StatusKontradiksi" AS ENUM ('TERBUKA', 'DISELESAIKAN', 'BUKAN_KONTRADIKSI');

-- CreateTable
CREATE TABLE "Kontradiksi" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "entriAId" TEXT NOT NULL,
    "entriBId" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "status" "StatusKontradiksi" NOT NULL DEFAULT 'TERBUKA',
    "tindakanRtlsId" TEXT,
    "catatan" TEXT,
    "diputuskanOlehId" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Kontradiksi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrafResume" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "versi" INTEGER NOT NULL,
    "isi" TEXT NOT NULL,
    "otomatis" BOOLEAN NOT NULL DEFAULT true,
    "final" BOOLEAN NOT NULL DEFAULT false,
    "dokumenId" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrafResume_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Kontradiksi_perkaraId_status_idx" ON "Kontradiksi"("perkaraId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Kontradiksi_entriAId_entriBId_jenis_key" ON "Kontradiksi"("entriAId", "entriBId", "jenis");

-- CreateIndex
CREATE UNIQUE INDEX "DrafResume_perkaraId_versi_key" ON "DrafResume"("perkaraId", "versi");

-- AddForeignKey
ALTER TABLE "Kontradiksi" ADD CONSTRAINT "Kontradiksi_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrafResume" ADD CONSTRAINT "DrafResume_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

