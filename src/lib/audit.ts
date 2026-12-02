import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export type AuditInput = {
  aksi: string;
  penggunaId?: string | null;
  objekJenis?: string;
  objekId?: string;
  detail?: Prisma.InputJsonValue;
};

export async function infoKlien() {
  let h: Headers;
  try {
    h = await headers();
  } catch {
    return { ip: null, userAgent: "sistem" }; // dipanggil di luar request (skrip/sinkronisasi)
  }
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 500) ?? null };
}

/** Mencatat satu aksi ke log audit (append-only). Dipanggil oleh setiap aksi di server. */
export async function catatAudit(input: AuditInput) {
  const { ip, userAgent } = await infoKlien();
  await db.auditLog.create({
    data: {
      aksi: input.aksi,
      penggunaId: input.penggunaId ?? null,
      objekJenis: input.objekJenis,
      objekId: input.objekId,
      detail: input.detail,
      ip,
      userAgent,
    },
  });
}
