/**
 * Penilaian penempatan room (RM-09) — fungsi murni, tanpa database.
 * Setiap aturan yang cocok menambah bobot ke jenis room (UTAMA atau PENDUKUNG).
 *   dominasi  = (skor teratas − skor kedua) / skor teratas
 *   kecukupan = min(1, skor teratas / skorCukup)
 *   keyakinan = dominasi × kecukupan        → di bawah ambangKeyakinan = TRIASE (RM-11)
 */
import type { AturanPenempatan, JenisPihak, PeranPihak, SetAturanPenempatan } from "@prisma/client";

export type DataAnalisis = {
  teks: string;
  pasal: { uuKode: string; uuSingkatan: string; nomor: string }[];
  buktiElektronikUtama: boolean;
  indikasiAliranDana: boolean;
  nilaiKerugian: bigint | null;
  pihak: { peran: PeranPihak; jenis: JenisPihak; usia: number | null; korbanKekerasanSeksual: boolean; penyelenggaraNegara: boolean }[];
};

export type AturanRingkas = Pick<AturanPenempatan, "id" | "jenisSinyal" | "nilai" | "jenisRoom" | "peranRoom" | "bobot" | "keterangan">;
export type ParameterSet = Pick<SetAturanPenempatan, "skorCukup" | "ambangKeyakinan" | "skorPendukungMin">;

export type SinyalCocok = { aturanId: string; jenisSinyal: string; peranRoom: "UTAMA" | "PENDUKUNG"; bobot: number; bukti: string; keterangan: string | null };
export type SkorJenis = { jenis: string; utama: number; pendukung: number; sinyal: SinyalCocok[] };
export type HasilSkor = {
  perJenis: SkorJenis[];
  jenisUtama: string | null;
  keyakinan: number;
  pendukung: string[];
  kandidat: string[];
  perluTriase: boolean;
  alasanTriase: string | null;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function cocokkan(a: AturanRingkas, d: DataAnalisis): string | null {
  switch (a.jenisSinyal) {
    case "UU": {
      const p = d.pasal.find((x) => x.uuKode === a.nilai);
      return p ? `Pasal ${p.nomor} ${p.uuSingkatan}` : null;
    }
    case "PASAL": {
      const i = a.nilai.indexOf(":");
      const uu = a.nilai.slice(0, i), nomor = a.nilai.slice(i + 1);
      const p = d.pasal.find((x) => x.uuKode === uu && x.nomor === nomor);
      return p ? `Pasal ${p.nomor} ${p.uuSingkatan}` : null;
    }
    case "KATA_KUNCI": {
      const kata = a.nilai.split("|").map((k) => k.trim()).filter(Boolean);
      if (!kata.length) return null;
      const m = new RegExp(`(?<![\\p{L}\\p{N}])(${kata.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu").exec(d.teks);
      return m ? `kata "${m[1].toLowerCase()}" di uraian` : null;
    }
    case "BUKTI_ELEKTRONIK":
      return d.buktiElektronikUtama ? "bukti elektronik sebagai sarana utama" : null;
    case "ALIRAN_DANA":
      return d.indikasiAliranDana ? "indikasi aliran dana" : null;
    case "KERUGIAN_MIN":
      return d.nilaiKerugian !== null && d.nilaiKerugian >= BigInt(a.nilai || "0") ? `kerugian Rp${Number(d.nilaiKerugian).toLocaleString("id-ID")}` : null;
    case "PIHAK_ANAK": {
      const p = d.pihak.find((x) => (x.peran === "KORBAN" || x.peran === "TERSANGKA") && x.usia !== null && x.usia < 18);
      return p ? `${p.peran === "KORBAN" ? "korban" : "tersangka"} berusia ${p.usia} tahun saat tempus` : null;
    }
    case "KORBAN_KEKERASAN_SEKSUAL":
      return d.pihak.some((x) => x.peran === "KORBAN" && x.korbanKekerasanSeksual) ? "korban kekerasan seksual" : null;
    case "PENYELENGGARA_NEGARA":
      return d.pihak.some((x) => x.peran === "TERSANGKA" && x.penyelenggaraNegara) ? "tersangka penyelenggara negara" : null;
    case "TERSANGKA_KORPORASI":
      return d.pihak.some((x) => x.peran === "TERSANGKA" && x.jenis === "KORPORASI") ? "tersangka korporasi" : null;
    default:
      return null;
  }
}

export function hitungSkor(d: DataAnalisis, aturan: AturanRingkas[], param: ParameterSet): HasilSkor {
  const peta = new Map<string, SkorJenis>();
  for (const a of aturan) {
    const bukti = cocokkan(a, d);
    if (!bukti) continue;
    const s = peta.get(a.jenisRoom) ?? { jenis: a.jenisRoom, utama: 0, pendukung: 0, sinyal: [] };
    if (a.peranRoom === "UTAMA") s.utama += a.bobot;
    else s.pendukung += a.bobot;
    s.sinyal.push({ aturanId: a.id, jenisSinyal: a.jenisSinyal, peranRoom: a.peranRoom, bobot: a.bobot, bukti, keterangan: a.keterangan });
    peta.set(a.jenisRoom, s);
  }
  const perJenis = [...peta.values()].sort((a, b) => b.utama - a.utama || b.pendukung - a.pendukung || a.jenis.localeCompare(b.jenis));
  const teratas = perJenis[0]?.utama ?? 0;
  const kedua = perJenis[1]?.utama ?? 0;
  const kandidat = perJenis.filter((s) => s.utama > 0).slice(0, 3).map((s) => s.jenis);

  if (teratas === 0) {
    return { perJenis, jenisUtama: null, keyakinan: 0, pendukung: [], kandidat, perluTriase: true, alasanTriase: "Tidak ada sinyal yang cocok dengan aturan penempatan" };
  }
  const dominasi = (teratas - kedua) / teratas;
  const kecukupan = Math.min(1, teratas / param.skorCukup);
  const keyakinan = Math.round(dominasi * kecukupan * 100) / 100;
  const jenisUtama = perJenis[0].jenis;
  const pendukung = perJenis.filter((s) => s.jenis !== jenisUtama && s.pendukung >= param.skorPendukungMin).map((s) => s.jenis);
  const perluTriase = keyakinan < param.ambangKeyakinan;
  let alasanTriase: string | null = null;
  if (perluTriase) {
    alasanTriase =
      dominasi < 0.5
        ? `Sinyal bertentangan: ${jenisUtama} (${teratas}) vs ${perJenis[1].jenis} (${kedua})`
        : `Sinyal lemah: skor ${jenisUtama} ${teratas} dari ${param.skorCukup} yang dianggap cukup`;
  }
  return { perJenis, jenisUtama, keyakinan, pendukung, kandidat, perluTriase, alasanTriase };
}

/** Ringkasan alasan untuk ditampilkan & dicatat, mis. "TIPIDSIBER: Pasal 30 jo. 46 UU ITE (+60), …". */
export function ringkasAlasan(h: HasilSkor): string {
  const bagian = h.perJenis
    .filter((s) => s.utama > 0)
    .slice(0, 3)
    .map((s) => `${s.jenis} ${s.utama}: ${s.sinyal.filter((x) => x.peranRoom === "UTAMA").map((x) => `${x.bukti} (+${x.bobot})`).join(", ")}`);
  const teks = bagian.join(" · ") || "tidak ada sinyal";
  return `${teks}. Keyakinan ${Math.round(h.keyakinan * 100)}%${h.alasanTriase ? ` — ${h.alasanTriase}` : ""}.`;
}
