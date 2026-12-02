-- AlterTable
ALTER TABLE "SaranScreening" ADD COLUMN     "alasan" TEXT,
ADD COLUMN     "arah" TEXT NOT NULL DEFAULT 'MENDUKUNG',
ADD COLUMN     "sumber" TEXT NOT NULL DEFAULT 'KAMUS';

-- AlterTable
ALTER TABLE "ScreeningBap" ADD COLUMN     "aiSelesaiPada" TIMESTAMP(3),
ADD COLUMN     "catatanAi" TEXT,
ADD COLUMN     "disamarkan" BOOLEAN,
ADD COLUMN     "modeAi" TEXT,
ADD COLUMN     "modelAi" TEXT,
ADD COLUMN     "pertanyaanLanjutan" JSONB,
ADD COLUMN     "ringkasanAi" TEXT,
ADD COLUMN     "statusAi" TEXT NOT NULL DEFAULT 'TIDAK_AKTIF';
