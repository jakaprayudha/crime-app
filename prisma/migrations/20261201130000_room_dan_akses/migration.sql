-- CreateEnum
CREATE TYPE "SumberPengguna" AS ENUM ('PERSONEL', 'MANUAL');

-- CreateEnum
CREATE TYPE "TingkatRoom" AS ENUM ('KESATUAN', 'DIREKTORAT', 'SUBDIT', 'UNIT');

-- AlterTable
ALTER TABLE "Pengguna" DROP COLUMN "satuan",
ADD COLUMN     "roomId" TEXT,
ADD COLUMN     "sumber" "SumberPengguna" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "tingkat" "TingkatRoom" NOT NULL,
    "indukId" TEXT,
    "jenisKode" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KonfigurasiJenisRoom" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "lingkupPerkara" TEXT NOT NULL,
    "dasarHukumKhusus" TEXT[],
    "ahliDefault" TEXT[],
    "templateKhusus" TEXT[],
    "checklistTambahan" TEXT[],
    "tenggatRtlsHari" INTEGER NOT NULL DEFAULT 14,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "berlakuMulai" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KonfigurasiJenisRoom_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "Perkara" (
    "id" TEXT NOT NULL,
    "nomorLp" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENYIDIKAN',
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Perkara_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormatNomorSurat" (
    "id" TEXT NOT NULL,
    "direktoratId" TEXT NOT NULL,
    "jenisSurat" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FormatNomorSurat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenghitungNomorSurat" (
    "formatId" TEXT NOT NULL,
    "tahun" INTEGER NOT NULL,
    "terakhir" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PenghitungNomorSurat_pkey" PRIMARY KEY ("formatId","tahun")
);

-- CreateIndex
CREATE UNIQUE INDEX "Room_kode_key" ON "Room"("kode");

-- CreateIndex
CREATE INDEX "Room_indukId_idx" ON "Room"("indukId");

-- CreateIndex
CREATE UNIQUE INDEX "Perkara_nomorLp_key" ON "Perkara"("nomorLp");

-- CreateIndex
CREATE INDEX "Perkara_unitId_idx" ON "Perkara"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "FormatNomorSurat_direktoratId_jenisSurat_key" ON "FormatNomorSurat"("direktoratId", "jenisSurat");

-- CreateIndex
CREATE INDEX "Pengguna_roomId_idx" ON "Pengguna"("roomId");

-- AddForeignKey
ALTER TABLE "Pengguna" ADD CONSTRAINT "Pengguna_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_indukId_fkey" FOREIGN KEY ("indukId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_jenisKode_fkey" FOREIGN KEY ("jenisKode") REFERENCES "KonfigurasiJenisRoom"("kode") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Perkara" ADD CONSTRAINT "Perkara_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormatNomorSurat" ADD CONSTRAINT "FormatNomorSurat_direktoratId_fkey" FOREIGN KEY ("direktoratId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenghitungNomorSurat" ADD CONSTRAINT "PenghitungNomorSurat_formatId_fkey" FOREIGN KEY ("formatId") REFERENCES "FormatNomorSurat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

