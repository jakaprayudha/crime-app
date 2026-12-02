"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { wajibLogin } from "@/lib/sesi";
import { PERAN_BUAT_PERKARA } from "@/lib/peran";
import { pesanGalat } from "@/lib/form";
import { wherePerkara } from "@/lib/akses";
import { cariPasal, pasalUntukPerkara, type PasalDTO } from "@/lib/perkara/pasal-dto";
import { buatPerkara, GalatValidasi, ubahPerkara } from "@/lib/perkara/simpan";

const tanggal = (s: string) => {
  const d = new Date(s.length === 16 ? s + ":00+07:00" : s);
  return isNaN(d.getTime()) ? new Date() : d;
};

export async function cariPasalAksi(q: string, tempusIso: string): Promise<PasalDTO[]> {
  await wajibLogin([...PERAN_BUAT_PERKARA]);
  return cariPasal(q, tanggal(tempusIso));
}

export async function muatUlangPasal(pasalIds: string[], tempusIso: string): Promise<PasalDTO[]> {
  await wajibLogin([...PERAN_BUAT_PERKARA]);
  return (await Promise.all(pasalIds.slice(0, 20).map((id) => pasalUntukPerkara(id, tanggal(tempusIso))))).filter((x): x is PasalDTO => !!x);
}

export type HasilSimpan =
  | { galat: string }
  | { ok: true; perkaraId: string; status: string; jalur: string | null; alasan: string; keyakinan: number; bolehBuka: boolean }
  | undefined;

/** Menyimpan perkara (baru atau ubah). Isi formulir dikirim sebagai JSON di kolom `payload`. */
export async function simpanPerkaraAksi(_: HasilSimpan, f: FormData): Promise<HasilSimpan> {
  const p = await wajibLogin();
  let input: unknown;
  try {
    input = JSON.parse(String(f.get("payload") ?? ""));
  } catch {
    return { galat: "Data formulir tidak terbaca" };
  }
  try {
    const perkaraId = String(f.get("perkaraId") ?? "");
    const r = perkaraId ? { perkaraId, ...(await ubahPerkara(p, perkaraId, input)) } : await buatPerkara(p, input);
    const bolehBuka = !!(await db.perkara.findFirst({ where: { AND: [{ id: r.perkaraId }, await wherePerkara(p)] }, select: { id: true } }));
    revalidatePath("/perkara");
    return { ok: true, perkaraId: r.perkaraId, status: r.penempatan.status, jalur: r.penempatan.jalur, alasan: r.penempatan.alasan, keyakinan: r.penempatan.keyakinan, bolehBuka };
  } catch (e) {
    if (e instanceof GalatValidasi) return { galat: e.message };
    console.error(e);
    return { galat: pesanGalat(e) };
  }
}
