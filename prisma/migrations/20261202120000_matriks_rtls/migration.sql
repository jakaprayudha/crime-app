-- CreateEnum
CREATE TYPE "JenisAlatBukti" AS ENUM ('KETERANGAN_SAKSI', 'KETERANGAN_AHLI', 'SURAT', 'KETERANGAN_TERSANGKA', 'BUKTI_ELEKTRONIK', 'BARANG_BUKTI');

-- CreateEnum
CREATE TYPE "SumberRtls" AS ENUM ('MATRIKS_UNSUR', 'KONTRADIKSI_KRONOLOGIS', 'P19', 'GELAR', 'LAINNYA');

-- CreateEnum
CREATE TYPE "StatusRtls" AS ENUM ('BELUM_MULAI', 'BERJALAN', 'TERHAMBAT', 'SELESAI');

-- CreateEnum
CREATE TYPE "PersetujuanRtls" AS ENUM ('MENUNGGU', 'DISETUJUI', 'DITOLAK');

-- AlterTable
ALTER TABLE "Dokumen" ADD COLUMN     "dicap" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ditandatangani" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "formilOlehId" TEXT,
ADD COLUMN     "formilPada" TIMESTAMP(3),
ADD COLUMN     "sumberNomor" "SumberTanggal";

-- AlterTable
ALTER TABLE "JenisDokumen" ADD COLUMN     "alatBukti" "JenisAlatBukti",
ADD COLUMN     "formil" TEXT[],
ADD COLUMN     "pasangan" TEXT,
ADD COLUMN     "wajibBerkas" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Perkara" ADD COLUMN     "targetP21" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "BuktiUnsur" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "unsurId" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "jenis" "JenisAlatBukti" NOT NULL,
    "halaman" TEXT,
    "keterangan" TEXT,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuktiUnsur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistManual" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "butir" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "catatan" TEXT,
    "dokumenId" TEXT,
    "olehId" TEXT NOT NULL,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChecklistManual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PengirimanBerkas" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "ke" INTEGER NOT NULL,
    "dikirimOlehId" TEXT NOT NULL,
    "dikirimPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kunciPenyimpanan" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "ukuran" INTEGER NOT NULL,
    "halaman" INTEGER NOT NULL,
    "ringkasan" JSONB NOT NULL,
    "hasil" TEXT,
    "nomorHasil" TEXT,
    "tanggalHasil" TIMESTAMP(3),

    CONSTRAINT "PengirimanBerkas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TindakanRtls" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "tindakan" TEXT NOT NULL,
    "sumber" "SumberRtls" NOT NULL,
    "pjId" TEXT NOT NULL,
    "tenggat" TIMESTAMP(3) NOT NULL,
    "status" "StatusRtls" NOT NULL DEFAULT 'BELUM_MULAI',
    "catatanStatus" TEXT,
    "persetujuan" "PersetujuanRtls" NOT NULL DEFAULT 'MENUNGGU',
    "diputuskanOlehId" TEXT,
    "diputuskanPada" TIMESTAMP(3),
    "catatanPersetujuan" TEXT,
    "selesaiPada" TIMESTAMP(3),
    "petunjukP19Id" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TindakanRtls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TindakanUnsur" (
    "tindakanId" TEXT NOT NULL,
    "unsurId" TEXT NOT NULL,

    CONSTRAINT "TindakanUnsur_pkey" PRIMARY KEY ("tindakanId","unsurId")
);

-- CreateTable
CREATE TABLE "BuktiTindakan" (
    "tindakanId" TEXT NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuktiTindakan_pkey" PRIMARY KEY ("tindakanId","dokumenId")
);

-- CreateTable
CREATE TABLE "RiwayatTenggatRtls" (
    "id" TEXT NOT NULL,
    "tindakanId" TEXT NOT NULL,
    "dari" TIMESTAMP(3) NOT NULL,
    "ke" TIMESTAMP(3) NOT NULL,
    "alasan" TEXT NOT NULL,
    "olehId" TEXT NOT NULL,
    "waktu" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiwayatTenggatRtls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "P19" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "pengirimanId" TEXT NOT NULL,
    "nomorSurat" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "dokumenId" TEXT,
    "dicatatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "P19_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PetunjukP19" (
    "id" TEXT NOT NULL,
    "p19Id" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "teks" TEXT NOT NULL,

    CONSTRAINT "PetunjukP19_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notifikasi" (
    "id" TEXT NOT NULL,
    "penggunaId" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "tautan" TEXT,
    "kunci" TEXT,
    "dibaca" BOOLEAN NOT NULL DEFAULT false,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notifikasi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BuktiUnsur_perkaraId_idx" ON "BuktiUnsur"("perkaraId");

-- CreateIndex
CREATE UNIQUE INDEX "BuktiUnsur_perkaraId_unsurId_dokumenId_key" ON "BuktiUnsur"("perkaraId", "unsurId", "dokumenId");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistManual_perkaraId_butir_key" ON "ChecklistManual"("perkaraId", "butir");

-- CreateIndex
CREATE UNIQUE INDEX "PengirimanBerkas_perkaraId_ke_key" ON "PengirimanBerkas"("perkaraId", "ke");

-- CreateIndex
CREATE UNIQUE INDEX "TindakanRtls_petunjukP19Id_key" ON "TindakanRtls"("petunjukP19Id");

-- CreateIndex
CREATE INDEX "TindakanRtls_persetujuan_status_tenggat_idx" ON "TindakanRtls"("persetujuan", "status", "tenggat");

-- CreateIndex
CREATE UNIQUE INDEX "TindakanRtls_perkaraId_nomor_key" ON "TindakanRtls"("perkaraId", "nomor");

-- CreateIndex
CREATE UNIQUE INDEX "P19_pengirimanId_key" ON "P19"("pengirimanId");

-- CreateIndex
CREATE UNIQUE INDEX "PetunjukP19_p19Id_nomor_key" ON "PetunjukP19"("p19Id", "nomor");

-- CreateIndex
CREATE UNIQUE INDEX "Notifikasi_kunci_key" ON "Notifikasi"("kunci");

-- CreateIndex
CREATE INDEX "Notifikasi_penggunaId_dibaca_dibuatPada_idx" ON "Notifikasi"("penggunaId", "dibaca", "dibuatPada");

-- AddForeignKey
ALTER TABLE "BuktiUnsur" ADD CONSTRAINT "BuktiUnsur_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuktiUnsur" ADD CONSTRAINT "BuktiUnsur_unsurId_fkey" FOREIGN KEY ("unsurId") REFERENCES "UnsurPasal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuktiUnsur" ADD CONSTRAINT "BuktiUnsur_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistManual" ADD CONSTRAINT "ChecklistManual_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PengirimanBerkas" ADD CONSTRAINT "PengirimanBerkas_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TindakanRtls" ADD CONSTRAINT "TindakanRtls_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TindakanRtls" ADD CONSTRAINT "TindakanRtls_pjId_fkey" FOREIGN KEY ("pjId") REFERENCES "Pengguna"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TindakanRtls" ADD CONSTRAINT "TindakanRtls_petunjukP19Id_fkey" FOREIGN KEY ("petunjukP19Id") REFERENCES "PetunjukP19"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TindakanUnsur" ADD CONSTRAINT "TindakanUnsur_tindakanId_fkey" FOREIGN KEY ("tindakanId") REFERENCES "TindakanRtls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TindakanUnsur" ADD CONSTRAINT "TindakanUnsur_unsurId_fkey" FOREIGN KEY ("unsurId") REFERENCES "UnsurPasal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuktiTindakan" ADD CONSTRAINT "BuktiTindakan_tindakanId_fkey" FOREIGN KEY ("tindakanId") REFERENCES "TindakanRtls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuktiTindakan" ADD CONSTRAINT "BuktiTindakan_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiwayatTenggatRtls" ADD CONSTRAINT "RiwayatTenggatRtls_tindakanId_fkey" FOREIGN KEY ("tindakanId") REFERENCES "TindakanRtls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "P19" ADD CONSTRAINT "P19_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "P19" ADD CONSTRAINT "P19_pengirimanId_fkey" FOREIGN KEY ("pengirimanId") REFERENCES "PengirimanBerkas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetunjukP19" ADD CONSTRAINT "PetunjukP19_p19Id_fkey" FOREIGN KEY ("p19Id") REFERENCES "P19"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notifikasi" ADD CONSTRAINT "Notifikasi_penggunaId_fkey" FOREIGN KEY ("penggunaId") REFERENCES "Pengguna"("id") ON DELETE CASCADE ON UPDATE CASCADE;

