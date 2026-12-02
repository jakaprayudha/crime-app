-- AlterTable
ALTER TABLE "Perkara" ADD COLUMN     "catatanTinjau" TEXT,
ADD COLUMN     "pasalPerluDitinjau" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tempusDariKronologis" BOOLEAN NOT NULL DEFAULT false;

