-- CreateEnum
CREATE TYPE "StatusPermintaanAhli" AS ENUM ('MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DIMINTA', 'DITERIMA_AHLI', 'PEMERIKSAAN_BAHAN', 'PEMERIKSAAN_AHLI', 'BAP_SELESAI', 'DITOLAK', 'DIBATALKAN');

-- CreateTable
CREATE TABLE "BidangAhli" (
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "dipakai" TEXT NOT NULL,
    "templat" TEXT[],
    "uuTerkait" TEXT[],
    "urutan" INTEGER NOT NULL,

    CONSTRAINT "BidangAhli_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "Ahli" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "bidang" TEXT[],
    "instansi" TEXT NOT NULL,
    "sertifikasi" TEXT,
    "berlakuSampai" TIMESTAMP(3),
    "kontak" TEXT,
    "nikHash" TEXT,
    "konflik" TEXT[],
    "penggunaId" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ahli_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AhliFavorit" (
    "roomId" TEXT NOT NULL,
    "ahliId" TEXT NOT NULL,

    CONSTRAINT "AhliFavorit_pkey" PRIMARY KEY ("roomId","ahliId")
);

-- CreateTable
CREATE TABLE "PermintaanAhli" (
    "id" TEXT NOT NULL,
    "perkaraId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "ahliId" TEXT NOT NULL,
    "bidangKode" TEXT NOT NULL,
    "alasan" TEXT NOT NULL,
    "biaya" BIGINT,
    "status" "StatusPermintaanAhli" NOT NULL DEFAULT 'MENUNGGU_PERSETUJUAN',
    "tindakanRtlsId" TEXT,
    "nomorSurat" TEXT,
    "dokumenSuratId" TEXT,
    "jadwalPemeriksaan" TIMESTAMP(3),
    "bapDokumenId" TEXT,
    "pernyataanAhli" TEXT,
    "tenggatTerima" TIMESTAMP(3),
    "tenggatBahan" TIMESTAMP(3),
    "tenggatPemeriksaan" TIMESTAMP(3),
    "tenggatBap" TIMESTAMP(3),
    "diputuskanOlehId" TEXT,
    "catatanKeputusan" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PermintaanAhli_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PertanyaanAhli" (
    "id" TEXT NOT NULL,
    "permintaanId" TEXT NOT NULL,
    "nomor" INTEGER NOT NULL,
    "teks" TEXT NOT NULL,
    "jawaban" TEXT,
    "entriId" TEXT,

    CONSTRAINT "PertanyaanAhli_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PertanyaanUnsur" (
    "pertanyaanId" TEXT NOT NULL,
    "unsurId" TEXT NOT NULL,

    CONSTRAINT "PertanyaanUnsur_pkey" PRIMARY KEY ("pertanyaanId","unsurId")
);

-- CreateTable
CREATE TABLE "BahanAhli" (
    "id" TEXT NOT NULL,
    "permintaanId" TEXT NOT NULL,
    "dokumenId" TEXT,
    "barangBuktiId" TEXT,
    "hashDiperiksa" TEXT,
    "olehId" TEXT NOT NULL,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BahanAhli_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiwayatPermintaanAhli" (
    "id" TEXT NOT NULL,
    "permintaanId" TEXT NOT NULL,
    "status" "StatusPermintaanAhli" NOT NULL,
    "olehId" TEXT,
    "catatan" TEXT,
    "waktu" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiwayatPermintaanAhli_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Ahli_penggunaId_key" ON "Ahli"("penggunaId");

-- CreateIndex
CREATE INDEX "PermintaanAhli_ahliId_status_idx" ON "PermintaanAhli"("ahliId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PermintaanAhli_perkaraId_nomor_key" ON "PermintaanAhli"("perkaraId", "nomor");

-- CreateIndex
CREATE UNIQUE INDEX "PertanyaanAhli_permintaanId_nomor_key" ON "PertanyaanAhli"("permintaanId", "nomor");

-- AddForeignKey
ALTER TABLE "Ahli" ADD CONSTRAINT "Ahli_penggunaId_fkey" FOREIGN KEY ("penggunaId") REFERENCES "Pengguna"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AhliFavorit" ADD CONSTRAINT "AhliFavorit_ahliId_fkey" FOREIGN KEY ("ahliId") REFERENCES "Ahli"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PermintaanAhli" ADD CONSTRAINT "PermintaanAhli_perkaraId_fkey" FOREIGN KEY ("perkaraId") REFERENCES "Perkara"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PermintaanAhli" ADD CONSTRAINT "PermintaanAhli_ahliId_fkey" FOREIGN KEY ("ahliId") REFERENCES "Ahli"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PertanyaanAhli" ADD CONSTRAINT "PertanyaanAhli_permintaanId_fkey" FOREIGN KEY ("permintaanId") REFERENCES "PermintaanAhli"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PertanyaanUnsur" ADD CONSTRAINT "PertanyaanUnsur_pertanyaanId_fkey" FOREIGN KEY ("pertanyaanId") REFERENCES "PertanyaanAhli"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PertanyaanUnsur" ADD CONSTRAINT "PertanyaanUnsur_unsurId_fkey" FOREIGN KEY ("unsurId") REFERENCES "UnsurPasal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BahanAhli" ADD CONSTRAINT "BahanAhli_permintaanId_fkey" FOREIGN KEY ("permintaanId") REFERENCES "PermintaanAhli"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiwayatPermintaanAhli" ADD CONSTRAINT "RiwayatPermintaanAhli_permintaanId_fkey" FOREIGN KEY ("permintaanId") REFERENCES "PermintaanAhli"("id") ON DELETE CASCADE ON UPDATE CASCADE;

