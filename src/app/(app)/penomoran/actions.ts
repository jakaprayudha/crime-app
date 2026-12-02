"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { catatAudit } from "@/lib/audit";
import { wajibLogin } from "@/lib/sesi";
import { PERAN_PENOMORAN } from "@/lib/peran";
import { direktoratDari, validasiFormat } from "@/lib/penomoran";

export async function ubahFormat(_: unknown, form: FormData): Promise<{ galat?: string; ok?: boolean } | undefined> {
  const p = await wajibLogin(PERAN_PENOMORAN);
  const id = String(form.get("id") ?? "");
  const format = String(form.get("format") ?? "").trim();
  const galat = validasiFormat(format);
  if (galat) return { galat };

  // Mindik hanya boleh mengubah format milik direktoratnya
  const dit = p.roomId ? await direktoratDari(p.roomId) : null;
  const lama = await db.formatNomorSurat.findUnique({ where: { id } });
  if (!dit || !lama || lama.direktoratId !== dit.id) {
    await catatAudit({ aksi: "AKSES_DITOLAK", penggunaId: p.id, objekJenis: "FormatNomorSurat", objekId: id });
    return { galat: "Akses ditolak" };
  }
  if (lama.format === format) return { ok: true };
  await db.formatNomorSurat.update({ where: { id }, data: { format } });
  await catatAudit({
    aksi: "UBAH_FORMAT_NOMOR",
    penggunaId: p.id,
    objekJenis: "FormatNomorSurat",
    objekId: id,
    detail: { jenisSurat: lama.jenisSurat, dari: lama.format, ke: format },
  });
  revalidatePath("/penomoran");
  return { ok: true };
}
