/**
 * Baca variabel lingkungan dengan toleran: buang spasi & tanda kutip pembungkus.
 * Panel hosting (Vercel, hPanel) menyimpan nilai apa adanya — `"true"` yang disalin dari .env.example
 * akan terbaca sebagai `"true"` (dengan kutip) tanpa pembersihan ini.
 */
export function env(nama: string): string | undefined {
  const v = process.env[nama];
  if (v === undefined) return undefined;
  return v.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
}

/** true/false dari env: true|1|ya|yes|on → true; false|0|tidak|no|off → false; selain itu → bawaan. */
export function envBool(nama: string, bawaan: boolean): boolean {
  const v = env(nama)?.toLowerCase();
  if (v === undefined || v === "") return bawaan;
  if (["true", "1", "ya", "yes", "on"].includes(v)) return true;
  if (["false", "0", "tidak", "no", "off"].includes(v)) return false;
  return bawaan;
}
