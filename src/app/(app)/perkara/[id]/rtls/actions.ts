"use server";

import { revalidatePath } from "next/cache";
import type { StatusRtls } from "@prisma/client";
import { wajibLogin } from "@/lib/sesi";
import type { HasilAksi } from "@/lib/form";
import { pesanGalat } from "@/lib/form";
import { aturTargetP21, buatTindakan, GalatRtls, lepasBuktiTindakan, putuskanTindakan, tautkanBuktiTindakan, ubahStatus, ubahTenggat, ubahTindakan } from "@/lib/rtls/layanan";

function tangani(e: unknown): HasilAksi {
  if (e instanceof GalatRtls) return { galat: e.message };
  console.error(e);
  return { galat: pesanGalat(e) };
}
const segarkan = (id: unknown) => { revalidatePath(`/perkara/${id}/rtls`); revalidatePath(`/perkara/${id}/kelengkapan`); };
const isianTindakan = (f: FormData) => ({ tindakan: f.get("tindakan"), sumber: f.get("sumber"), unsurIds: f.getAll("unsurIds").map(String), pjId: f.get("pjId"), tenggat: f.get("tenggat") });

export async function targetAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const r = await aturTargetP21(p, String(f.get("perkaraId")), String(f.get("tanggal") ?? ""), String(f.get("alasan") ?? ""));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: `Goal perkara tersimpan.${r.melewati ? ` Perhatian: ${r.melewati} tindakan bertenggat setelah target ini — sesuaikan tenggatnya.` : ""}` };
  } catch (e) {
    return tangani(e);
  }
}

export async function simpanTindakanAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const perkaraId = String(f.get("perkaraId"));
    const id = String(f.get("tindakanId") ?? "");
    if (id) await ubahTindakan(p, id, isianTindakan(f));
    else await buatTindakan(p, perkaraId, isianTindakan(f));
    segarkan(perkaraId);
    return { ok: true, pesan: id ? "Tindakan diperbarui dan diajukan ulang ke atasan" : "Tindakan dibuat — aktif setelah disetujui atasan" };
  } catch (e) {
    return tangani(e);
  }
}

export async function putuskanAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const setuju = f.get("keputusan") === "setuju";
    const ids = f.getAll("ids").map(String);
    await putuskanTindakan(p, ids, setuju, String(f.get("catatan") ?? ""));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: `${ids.length} tindakan ${setuju ? "disetujui" : "ditolak"}` };
  } catch (e) {
    return tangani(e);
  }
}

export async function statusAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await ubahStatus(p, String(f.get("tindakanId")), String(f.get("status")) as StatusRtls, String(f.get("catatan") ?? ""));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: "Status diperbarui" };
  } catch (e) {
    return tangani(e);
  }
}

export async function tenggatAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    await ubahTenggat(p, String(f.get("tindakanId")), String(f.get("tenggat") ?? ""), String(f.get("alasan") ?? ""));
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: "Tenggat diubah dan tercatat" };
  } catch (e) {
    return tangani(e);
  }
}

export async function buktiAksi(_: HasilAksi, f: FormData): Promise<HasilAksi> {
  try {
    const p = await wajibLogin();
    const id = String(f.get("tindakanId")), dok = String(f.get("dokumenId") ?? "");
    if (!dok) return { galat: "Pilih dokumen bukti" };
    if (f.get("lepas") === "1") await lepasBuktiTindakan(p, id, dok);
    else await tautkanBuktiTindakan(p, id, dok);
    segarkan(f.get("perkaraId"));
    return { ok: true, pesan: f.get("lepas") === "1" ? "Bukti dilepas" : "Bukti ditautkan" };
  } catch (e) {
    return tangani(e);
  }
}
