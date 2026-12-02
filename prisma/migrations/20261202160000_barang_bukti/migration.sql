-- CreateEnum
CREATE TYPE "StatusBarangBukti" AS ENUM ('DISITA', 'DIPERIKSA', 'DITITIPKAN', 'DIKEMBALIKAN', 'DIMUSNAHKAN', 'DISERAHKAN_TAHAP_II');

-- CreateEnum
CREATE TYPE "StatusMutasi" AS ENUM ('MENUNGGU_PENERIMA', 'MENUNGGU_PERSETUJUAN', 'SELESAI', 'DIBATALKAN');

-- CreateTable
CREATE TABLE "KategoriBarangBukti" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "khusus" BOOLEAN NOT NULL DEFAULT false,
    "elektronik" BOOLEAN NOT NULL DEFAULT false,
    "panduan" TEXT,
    "batasHari" INTEGER,
    "urutan" INTEGER NOT NULL,

    CONSTRAINT "KategoriBarangBukti_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "BarangBukti" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kategoriKode" TEXT NOT NULL,
    "jumlah" TEXT NOT NULL,
    "ciri" TEXT NOT NULL,
    "pihakAsalId" TEXT,
    "disitaPada" TIMESTAMP(3) NOT NULL,
    "dokumenSitaId" TEXT NOT NULL,
    "dokumenIzinId" TEXT,
    "lokasiSimpan" TEXT NOT NULL,
    "status" "StatusBarangBukti" NOT NULL DEFAULT 'DISITA',
    "pemegangId" TEXT,
    "pemegangLuar" TEXT,
    "penangananKhusus" TEXT,
    "hashAkuisisi" TEXT,
    "algoritmaHash" TEXT,
    "salinanKunci" TEXT,
    "salinanSha256" TEXT,
    "salinanNama" TEXT,
    "salinanUkuran" INTEGER,
    "hashDiperiksaPada" TIMESTAMP(3),
    "hashHasil" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarangBukti_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FotoBarangBukti" (
    "id" TEXT NOT NULL,
    "barangBuktiId" TEXT NOT NULL,
    "kunciPenyimpanan" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "ukuran" INTEGER NOT NULL,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FotoBarangBukti_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MutasiBarangBukti" (
    "id" TEXT NOT NULL,
    "barangBuktiId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "tujuan" TEXT NOT NULL,
    "dariId" TEXT,
    "dariLuar" TEXT,
    "keId" TEXT,
    "keLuar" TEXT,
    "lokasi" TEXT,
    "statusSebelum" "StatusBarangBukti",
    "statusSesudah" "StatusBarangBukti" NOT NULL,
    "dokumenId" TEXT,
    "catatan" TEXT,
    "status" "StatusMutasi" NOT NULL,
    "labelDipindai" BOOLEAN NOT NULL DEFAULT false,
    "hashDiperiksa" TEXT,
    "disetujuiOlehId" TEXT,
    "selesaiPada" TIMESTAMP(3),
    "hashRantai" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MutasiBarangBukti_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BarangBukti_label_key" ON "BarangBukti"("label");

-- CreateIndex
CREATE UNIQUE INDEX "BarangBukti_perkaraId_nomor_key" ON "BarangBukti"("perkaraId", "nomor");

-- CreateIndex
CREATE INDEX "MutasiBarangBukti_keId_status_idx" ON "MutasiBarangBukti"("keId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MutasiBarangBukti_barangBuktiId_urutan_key" ON "MutasiBarangBukti"("barangBuktiId", "urutan");

-- AddForeignKey
ALTER TABLE "BarangBukti" ADD CONSTRAINT "BarangBukti_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarangBukti" ADD CONSTRAINT "BarangBukti_kategoriKode_fkey" FOREIGN KEY ("kategoriKode") REFERENCES "KategoriBarangBukti"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarangBukti" ADD CONSTRAINT "BarangBukti_pihakAsalId_fkey" FOREIGN KEY ("pihakAsalId") REFERENCES "Pihak"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FotoBarangBukti" ADD CONSTRAINT "FotoBarangBukti_barangBuktiId_fkey" FOREIGN KEY ("barangBuktiId") REFERENCES "BarangBukti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MutasiBarangBukti" ADD CONSTRAINT "MutasiBarangBukti_barangBuktiId_fkey" FOREIGN KEY ("barangBuktiId") REFERENCES "BarangBukti"("id") ON DELETE CASCADE ON UPDATE CASCADE;

