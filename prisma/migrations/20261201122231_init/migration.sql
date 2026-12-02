-- CreateEnum
CREATE TYPE "Peran" AS ENUM ('PENYIDIK', 'KANIT', 'KASUBDIT', 'DIREKTUR', 'WASSIDIK', 'AHLI', 'MINDIK', 'PENGELOLA_ATURAN');

-- CreateEnum
CREATE TYPE "StatusSesi" AS ENUM ('PERLU_2FA', 'PERLU_AKTIVASI_2FA', 'AKTIF');

-- CreateTable
CREATE TABLE "Pengguna" (
    "id" TEXT NOT NULL,
    "nrp" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "pangkat" TEXT,
    "jabatan" TEXT,
    "satuan" TEXT,
    "email" TEXT,
    "peran" "Peran" NOT NULL,
    "kataSandiHash" TEXT NOT NULL,
    "totpSecret" TEXT,
    "totpAktif" BOOLEAN NOT NULL DEFAULT false,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "gagalLogin" INTEGER NOT NULL DEFAULT 0,
    "terkunciSampai" TIMESTAMP(3),
    "loginTerakhir" TIMESTAMP(3),
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diubahPada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pengguna_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sesi" (
    "id" TEXT NOT NULL,
    "penggunaId" TEXT NOT NULL,
    "status" "StatusSesi" NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "dibuatPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kedaluwarsa" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sesi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "waktu" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "penggunaId" TEXT,
    "aksi" TEXT NOT NULL,
    "objekJenis" TEXT,
    "objekId" TEXT,
    "detail" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pengguna_nrp_key" ON "Pengguna"("nrp");

-- CreateIndex
CREATE UNIQUE INDEX "Pengguna_email_key" ON "Pengguna"("email");

-- CreateIndex
CREATE INDEX "Sesi_penggunaId_idx" ON "Sesi"("penggunaId");

-- CreateIndex
CREATE INDEX "AuditLog_waktu_idx" ON "AuditLog"("waktu");

-- CreateIndex
CREATE INDEX "AuditLog_penggunaId_waktu_idx" ON "AuditLog"("penggunaId", "waktu");

-- CreateIndex
CREATE INDEX "AuditLog_objekJenis_objekId_idx" ON "AuditLog"("objekJenis", "objekId");

-- AddForeignKey
ALTER TABLE "Sesi" ADD CONSTRAINT "Sesi_penggunaId_fkey" FOREIGN KEY ("penggunaId") REFERENCES "Pengguna"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_penggunaId_fkey" FOREIGN KEY ("penggunaId") REFERENCES "Pengguna"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Log audit append-only (PRD: "tidak bisa dihapus").
CREATE OR REPLACE FUNCTION tolak_ubah_audit_log() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog bersifat append-only: % tidak diizinkan', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_tanpa_ubah
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION tolak_ubah_audit_log();

CREATE TRIGGER audit_log_tanpa_truncate
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION tolak_ubah_audit_log();
