/** Tanggal mulai berlaku KUHP & KUHAP baru. */
export const TANGGAL_KUHP_BARU = new Date("2026-01-02T00:00:00+07:00");

export const rezimDariTempus = (tempus: Date) => (tempus < TANGGAL_KUHP_BARU ? "PERALIHAN" : "BARU") as "PERALIHAN" | "BARU";

/** Usia (tahun penuh) pada tanggal tertentu. */
export function usiaPada(lahir: Date, pada: Date): number {
  let u = pada.getFullYear() - lahir.getFullYear();
  const m = pada.getMonth() - lahir.getMonth();
  if (m < 0 || (m === 0 && pada.getDate() < lahir.getDate())) u--;
  return u;
}

export const fmtTanggal = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) : "—";
