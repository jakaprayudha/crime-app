"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { wajibLogin } from "@/lib/sesi";

const skema = z
  .object({
    lama: z.string().min(1, "Kata sandi lama wajib diisi"),
    baru: z
      .string()
      .min(12, "Kata sandi baru minimal 12 karakter")
      .regex(/[a-z]/, "Harus mengandung huruf kecil")
      .regex(/[A-Z]/, "Harus mengandung huruf besar")
      .regex(/[0-9]/, "Harus mengandung angka"),
    ulang: z.string(),
  })
  .refine((d) => d.baru === d.ulang, { message: "Konfirmasi kata sandi tidak sama" })
  .refine((d) => d.baru !== d.lama, { message: "Kata sandi baru harus berbeda dari yang lama" });

export async function gantiKataSandi(_: unknown, form: FormData): Promise<{ galat?: string; ok?: boolean } | undefined> {
  const p = await wajibLogin();
  const data = skema.safeParse(Object.fromEntries(form));
  if (!data.success) return { galat: data.error.issues[0].message };
  if (!(await bcrypt.compare(data.data.lama, p.kataSandiHash))) {
    await catatAudit({ aksi: "GANTI_SANDI_GAGAL", penggunaId: p.id });
    return { galat: "Kata sandi lama salah." };
  }
  await db.pengguna.update({ where: { id: p.id }, data: { kataSandiHash: await bcrypt.hash(data.data.baru, 12) } });
  await catatAudit({ aksi: "GANTI_SANDI", penggunaId: p.id, objekJenis: "Pengguna", objekId: p.id });
  return { ok: true };
}
