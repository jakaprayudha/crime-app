"use server";

import { revalidatePath } from "next/cache";
import { wajibLogin } from "@/lib/sesi";
import { db } from "@/lib/db";
import type { HasilAksi } from "@/lib/form";

export async function tandaiSemuaAksi(_: HasilAksi): Promise<HasilAksi> {
  const p = await wajibLogin();
  const r = await db.notifikasi.updateMany({ where: { penggunaId: p.id, dibaca: false }, data: { dibaca: true } });
  revalidatePath("/", "layout");
  return { ok: true, pesan: `${r.count} notifikasi ditandai dibaca` };
}
