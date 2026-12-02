import type { PasalVersi } from "@prisma/client";

export const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

export const rupiah = (n: bigint | number) => "Rp" + Number(n).toLocaleString("id-ID");

export function teksBulan(bulan: number) {
  const t = Math.floor(bulan / 12), b = bulan % 12;
  return [t && `${t} tahun`, b && `${b} bulan`].filter(Boolean).join(" ") || "0 bulan";
}

type Ancaman = Pick<
  PasalVersi,
  "pidanaMati" | "seumurHidup" | "penjaraMinBulan" | "penjaraMaksBulan" | "kategoriDendaMin" | "kategoriDendaMaks" | "dendaMinRupiah" | "dendaMaksRupiah" | "catatanAncaman"
>;

/** Teks ancaman pidana yang mudah dibaca. `nominalKategori` = nominal kategori denda I–VIII yang berlaku. */
export function teksAncaman(v: Ancaman, nominalKategori?: bigint[] | null): string {
  const penjara: string[] = [];
  if (v.pidanaMati) penjara.push("pidana mati");
  if (v.seumurHidup) penjara.push("penjara seumur hidup");
  if (v.penjaraMaksBulan)
    penjara.push(
      v.penjaraMinBulan
        ? `penjara ${teksBulan(v.penjaraMinBulan)} s.d. ${teksBulan(v.penjaraMaksBulan)}`
        : `penjara paling lama ${teksBulan(v.penjaraMaksBulan)}`,
    );
  const kat = (k: number) => `kategori ${ROMAWI[k - 1]}${nominalKategori?.[k - 1] ? ` (${rupiah(nominalKategori[k - 1])})` : ""}`;
  let denda = "";
  if (v.kategoriDendaMaks) denda = v.kategoriDendaMin ? `denda ${kat(v.kategoriDendaMin)} s.d. ${kat(v.kategoriDendaMaks)}` : `denda paling banyak ${kat(v.kategoriDendaMaks)}`;
  else if (v.dendaMaksRupiah) denda = v.dendaMinRupiah ? `denda ${rupiah(v.dendaMinRupiah)} s.d. ${rupiah(v.dendaMaksRupiah)}` : `denda paling banyak ${rupiah(v.dendaMaksRupiah)}`;
  const isi = [penjara.join(" atau "), denda].filter(Boolean).join(v.penjaraMinBulan && denda ? " dan " : " atau ");
  return (isi || "—") + (v.catatanAncaman ? ` (${v.catatanAncaman})` : "");
}

/**
 * Jenis pidana baru KUHP baru yang mungkin (saran, bukan keputusan):
 * pidana pengawasan untuk ancaman penjara ≤ 5 tahun; kerja sosial untuk ancaman < 5 tahun.
 * (Rujukan Pasal 75 & 85 UU 1/2023 — wajib diverifikasi tim hukum.)
 */
export function pidanaAlternatif(v: Ancaman, uuKode: string): string[] {
  if (uuKode !== "KUHP_BARU" || v.pidanaMati || v.seumurHidup || !v.penjaraMaksBulan) return [];
  const hasil: string[] = [];
  if (v.penjaraMaksBulan <= 60) hasil.push("pidana pengawasan");
  if (v.penjaraMaksBulan < 60) hasil.push("pidana kerja sosial");
  return hasil;
}

/** Bobot keberatan ancaman untuk perbandingan asas "paling menguntungkan" (saran). */
function berat(v: Ancaman) {
  return (v.pidanaMati ? 10000 : 0) + (v.seumurHidup ? 5000 : 0) + (v.penjaraMaksBulan ?? 0);
}

/** "LAMA" / "BARU" / "SAMA" — mana yang ancaman maksimumnya lebih ringan. */
export function lebihRingan(lama: Ancaman, baru: Ancaman): "LAMA" | "BARU" | "SAMA" {
  const a = berat(lama), b = berat(baru);
  return a === b ? "SAMA" : a < b ? "LAMA" : "BARU";
}
