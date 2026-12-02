-- CreateEnum
CREATE TYPE "StatusSaranScreening" AS ENUM ('SARAN', 'DITERIMA', 'DITOLAK');

-- CreateTable
CREATE TABLE "ScreeningBap" (
    "id" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "versiId" TEXT NOT NULL,
    "jenisTerdeteksi" TEXT,
    "namaTerperiksa" TEXT,
    "pihakId" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScreeningBap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaranScreening" (
    "id" TEXT NOT NULL,
    "screeningId" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "unsurId" TEXT NOT NULL,
    "skor" DOUBLE PRECISION NOT NULL,
    "tingkat" TEXT NOT NULL,
    "kutipan" JSONB NOT NULL,
    "status" "StatusSaranScreening" NOT NULL DEFAULT 'SARAN',
    "diputuskanOlehId" TEXT,
    "diputuskanPada" TIMESTAMP(3),
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaranScreening_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScreeningBap_versiId_key" ON "ScreeningBap"("versiId");

-- CreateIndex
CREATE INDEX "ScreeningBap_dokumenId_idx" ON "ScreeningBap"("dokumenId");

-- CreateIndex
CREATE INDEX "SaranScreening_perkaraId_status_idx" ON "SaranScreening"("perkaraId", "status");

-- CreateIndex
CREATE INDEX "SaranScreening_dokumenId_idx" ON "SaranScreening"("dokumenId");

-- CreateIndex
CREATE UNIQUE INDEX "SaranScreening_screeningId_unsurId_key" ON "SaranScreening"("screeningId", "unsurId");

-- AddForeignKey
ALTER TABLE "ScreeningBap" ADD CONSTRAINT "ScreeningBap_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreeningBap" ADD CONSTRAINT "ScreeningBap_versiId_fkey" FOREIGN KEY ("versiId") REFERENCES "DokumenVersi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaranScreening" ADD CONSTRAINT "SaranScreening_screeningId_fkey" FOREIGN KEY ("screeningId") REFERENCES "ScreeningBap"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaranScreening" ADD CONSTRAINT "SaranScreening_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaranScreening" ADD CONSTRAINT "SaranScreening_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaranScreening" ADD CONSTRAINT "SaranScreening_unsurId_fkey" FOREIGN KEY ("unsurId") REFERENCES "UnsurPasal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
