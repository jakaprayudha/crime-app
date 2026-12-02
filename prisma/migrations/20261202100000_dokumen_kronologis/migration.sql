-- CreateEnum
CREATE TYPE "BagianBerkas" AS ENUM ('SAMPUL', 'LAPORAN', 'SURAT_PERINTAH', 'KRONOLOGIS', 'BAP', 'UPAYA_PAKSA', 'BARANG_BUKTI', 'GELAR', 'RESUME', 'P19');

-- CreateEnum
CREATE TYPE "StatusDokumen" AS ENUM ('AKTIF', 'DIHAPUS');

-- CreateEnum
CREATE TYPE "SumberTanggal" AS ENUM ('MANUAL', 'OCR');

-- CreateEnum
CREATE TYPE "StatusOcr" AS ENUM ('MENUNGGU', 'DIPROSES', 'SELESAI', 'GAGAL', 'TIDAK_DIDUKUNG');

-- CreateEnum
CREATE TYPE "JalurKronologis" AS ENUM ('PERISTIWA', 'PENANGANAN');

-- CreateEnum
CREATE TYPE "KeyakinanKronologis" AS ENUM ('BELUM_DIDUKUNG', 'SATU_SUMBER', 'DIKONFIRMASI', 'BERTENTANGAN');

-- CreateEnum
CREATE TYPE "AsalEntri" AS ENUM ('MANUAL', 'OTOMATIS');

-- CreateTable
CREATE TABLE "JenisDokumen" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "bagian" "BagianBerkas" NOT NULL,
    "urutan" INTEGER NOT NULL,
    "ringkasanPenanganan" TEXT,
    "perluPihak" BOOLEAN NOT NULL DEFAULT false,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "JenisDokumen_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "Dokumen" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "jenisKode" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "nomorSurat" TEXT,
    "tanggalDokumen" TIMESTAMP(3),
    "sumberTanggal" "SumberTanggal",
    "pihakId" TEXT,
    "status" "StatusDokumen" NOT NULL DEFAULT 'AKTIF',
    "alasanHapus" TEXT,
    "dihapusOlehId" TEXT,
    "dihapusPada" TIMESTAMP(3),
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dokumen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DokumenVersi" (
    "id" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "versi" INTEGER NOT NULL,
    "kunciPenyimpanan" TEXT NOT NULL,
    "namaFile" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "ukuran" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "statusOcr" "StatusOcr" NOT NULL DEFAULT 'MENUNGGU',
    "teksOcr" TEXT,
    "catatanOcr" TEXT,
    "jumlahHalaman" INTEGER,
    "ocrSelesaiPada" TIMESTAMP(3),
    "catatanPerubahan" TEXT,
    "diunggahOlehId" TEXT NOT NULL,
    "diunggahPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DokumenVersi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntriKronologis" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "jalur" "JalurKronologis" NOT NULL,
    "waktuMulai" TIMESTAMP(3) NOT NULL,
    "waktuSelesai" TIMESTAMP(3),
    "perkiraan" BOOLEAN NOT NULL DEFAULT false,
    "tempat" TEXT,
    "lintang" DOUBLE PRECISION,
    "bujur" DOUBLE PRECISION,
    "perbuatan" TEXT NOT NULL,
    "keyakinan" "KeyakinanKronologis" NOT NULL DEFAULT 'BELUM_DIDUKUNG',
    "ditandaiBertentangan" BOOLEAN NOT NULL DEFAULT false,
    "catatanBertentangan" TEXT,
    "asal" "AsalEntri" NOT NULL DEFAULT 'MANUAL',
    "dokumenAsalId" TEXT,
    "dibuatOlehId" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntriKronologis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntriPihak" (
    "entriId" TEXT NOT NULL,
    "pihakId" TEXT NOT NULL,

    CONSTRAINT "EntriPihak_pkey" PRIMARY KEY ("entriId","pihakId")
);

-- CreateTable
CREATE TABLE "EntriUnsur" (
    "entriId" TEXT NOT NULL,
    "unsurId" TEXT NOT NULL,

    CONSTRAINT "EntriUnsur_pkey" PRIMARY KEY ("entriId","unsurId")
);

-- CreateTable
CREATE TABLE "SumberEntri" (
    "id" TEXT NOT NULL,
    "entriId" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "halaman" TEXT,
    "kutipan" TEXT,

    CONSTRAINT "SumberEntri_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Dokumen_perkaraId_status_idx" ON "Dokumen"("perkaraId", "status");

-- CreateIndex
CREATE INDEX "DokumenVersi_statusOcr_idx" ON "DokumenVersi"("statusOcr");

-- CreateIndex
CREATE INDEX "DokumenVersi_sha256_idx" ON "DokumenVersi"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "DokumenVersi_dokumenId_versi_key" ON "DokumenVersi"("dokumenId", "versi");

-- CreateIndex
CREATE UNIQUE INDEX "EntriKronologis_dokumenAsalId_key" ON "EntriKronologis"("dokumenAsalId");

-- CreateIndex
CREATE INDEX "EntriKronologis_perkaraId_waktuMulai_idx" ON "EntriKronologis"("perkaraId", "waktuMulai");

-- CreateIndex
CREATE INDEX "SumberEntri_dokumenId_idx" ON "SumberEntri"("dokumenId");

-- AddForeignKey
ALTER TABLE "Dokumen" ADD CONSTRAINT "Dokumen_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dokumen" ADD CONSTRAINT "Dokumen_jenisKode_fkey" FOREIGN KEY ("jenisKode") REFERENCES "JenisDokumen"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dokumen" ADD CONSTRAINT "Dokumen_pihakId_fkey" FOREIGN KEY ("pihakId") REFERENCES "Pihak"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DokumenVersi" ADD CONSTRAINT "DokumenVersi_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriKronologis" ADD CONSTRAINT "EntriKronologis_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriKronologis" ADD CONSTRAINT "EntriKronologis_dokumenAsalId_fkey" FOREIGN KEY ("dokumenAsalId") REFERENCES "Dokumen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriPihak" ADD CONSTRAINT "EntriPihak_entriId_fkey" FOREIGN KEY ("entriId") REFERENCES "EntriKronologis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriPihak" ADD CONSTRAINT "EntriPihak_pihakId_fkey" FOREIGN KEY ("pihakId") REFERENCES "Pihak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriUnsur" ADD CONSTRAINT "EntriUnsur_entriId_fkey" FOREIGN KEY ("entriId") REFERENCES "EntriKronologis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntriUnsur" ADD CONSTRAINT "EntriUnsur_unsurId_fkey" FOREIGN KEY ("unsurId") REFERENCES "UnsurPasal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SumberEntri" ADD CONSTRAINT "SumberEntri_entriId_fkey" FOREIGN KEY ("entriId") REFERENCES "EntriKronologis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SumberEntri" ADD CONSTRAINT "SumberEntri_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

