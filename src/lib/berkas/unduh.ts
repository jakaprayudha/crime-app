/** Pemeriksaan hak untuk unduhan PDF berkas: peran yang melihat isi berkas (bukan Mindik) dalam cakupan room. */
import type { Pengguna } from "@prisma/client";
import { NextResponse } from "next/server";
import { db } from "../db";
import { wherePerkara } from "../akses";
import { punyaHak } from "../matriks-akses";
import { catatAudit } from "../audit";

export async function perkaraUntukUnduh(p: Pengguna, id: string, aksi: string) {
  const perkara = punyaHak(p.peran, "BERKAS", "L") && p.peran !== "MINDIK" ? await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } }) : null;
  if (!perkara) await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { aksi } });
  return perkara;
}

export function responsPdf(isi: Buffer, nama: string, sha: string) {
  return new NextResponse(new Uint8Array(isi), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(isi.length),
      "Content-Disposition": `attachment; filename="${nama}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Sha256": sha,
    },
  });
}

export const namaAman = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-");
