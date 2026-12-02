-- CreateEnum
CREATE TYPE "StatusTahanan" AS ENUM ('AKTIF', 'HARUS_DIBEBASKAN', 'DIBEBASKAN', 'DISERAHKAN_TAHAP_II');

-- CreateEnum
CREATE TYPE "JenisTahanan" AS ENUM ('RUTAN', 'RUMAH', 'KOTA');

-- CreateEnum
CREATE TYPE "StatusPengajuan" AS ENUM ('DIAJUKAN', 'DIKABULKAN', 'DITOLAK');

-- CreateTable
CREATE TABLE "BatasPenahanan" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "hari" INTEGER NOT NULL,
    "pemberi" TEXT NOT NULL,
    "setelah" TEXT[],
    "kelompok" TEXT NOT NULL DEFAULT 'SEMUA',
    "syaratKhusus" TEXT,
    "dasarJenis" TEXT[],
    "urutan" INTEGER NOT NULL,
    "versi" INTEGER NOT NULL,
    "berlakuMulai" TIMESTAMP(3) NOT NULL,
    "terverifikasi" BOOLEAN NOT NULL DEFAULT false,
    "catatan" TEXT,

    CONSTRAINT "BatasPenahanan_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "Tahanan" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "pihakId" TEXT NOT NULL,
    "anak" BOOLEAN NOT NULL DEFAULT false,
    "status" "StatusTahanan" NOT NULL DEFAULT 'AKTIF',
    "demiHukumPada" TIMESTAMP(3),
    "abaikan" JSONB,
    "dibebaskanPada" TIMESTAMP(3),
    "alasanBebas" TEXT,
    "catatanBebas" TEXT,
    "dokumenBebasId" TEXT,
    "terlambatJam" DOUBLE PRECISION,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tahanan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TahapTahanan" (
    "id" TEXT NOT NULL,
    "tahananId" TEXT NOT NULL,
    "urutan" INTEGER NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" TEXT NOT NULL,
    "hari" INTEGER NOT NULL,
    "jenisTahanan" "JenisTahanan",
    "lokasi" TEXT,
    "mulai" TIMESTAMP(3) NOT NULL,
    "berakhir" TIMESTAMP(3) NOT NULL,
    "dokumenId" TEXT NOT NULL,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TahapTahanan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PengajuanPerpanjangan" (
    "id" TEXT NOT NULL,
    "tahananId" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "ditujukan" TEXT NOT NULL,
    "nomorSurat" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "alasan" TEXT NOT NULL,
    "status" "StatusPengajuan" NOT NULL DEFAULT 'DIAJUKAN',
    "nomorKeputusan" TEXT,
    "tanggalKeputusan" TIMESTAMP(3),
    "catatanKeputusan" TEXT,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PengajuanPerpanjangan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Tahanan_status_idx" ON "Tahanan"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Tahanan_perkaraId_nomor_key" ON "Tahanan"("perkaraId", "nomor");

-- CreateIndex
CREATE INDEX "TahapTahanan_berakhir_idx" ON "TahapTahanan"("berakhir");

-- CreateIndex
CREATE UNIQUE INDEX "TahapTahanan_tahananId_urutan_key" ON "TahapTahanan"("tahananId", "urutan");

-- AddForeignKey
ALTER TABLE "Tahanan" ADD CONSTRAINT "Tahanan_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tahanan" ADD CONSTRAINT "Tahanan_pihakId_fkey" FOREIGN KEY ("pihakId") REFERENCES "Pihak"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TahapTahanan" ADD CONSTRAINT "TahapTahanan_tahananId_fkey" FOREIGN KEY ("tahananId") REFERENCES "Tahanan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TahapTahanan" ADD CONSTRAINT "TahapTahanan_dokumenId_fkey" FOREIGN KEY ("dokumenId") REFERENCES "Dokumen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PengajuanPerpanjangan" ADD CONSTRAINT "PengajuanPerpanjangan_tahananId_fkey" FOREIGN KEY ("tahananId") REFERENCES "Tahanan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

