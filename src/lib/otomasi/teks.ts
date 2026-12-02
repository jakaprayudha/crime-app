/** Utilitas teks murni untuk otomasi (aman dipakai di klien). */
const STOP = new Set(["yang", "dan", "di", "ke", "dari", "pada", "dengan", "untuk", "itu", "ini", "oleh", "sebagai", "dalam", "atas", "akan", "telah", "sudah", "tersebut", "para", "lalu", "kemudian", "juga", "jl", "jalan", "no", "nomor"]);

export function token(s: string) {
  return new Set(s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)));
}

export function jaccard(a: string, b: string) {
  const x = token(a), y = token(b);
  if (!x.size || !y.size) return 0;
  let sama = 0;
  for (const w of x) if (y.has(w)) sama++;
  return sama / (x.size + y.size - sama);
}

export type ButirNotulen = { teks: string; pj: string | null; hari: number | null; tanggal: string | null };

/**
 * R-06: uraikan notulen gelar menjadi calon tindakan. Baris bernomor/berpoin dianggap arahan; bila tidak ada, setiap baris ≥ 10 karakter.
 * Penanda opsional per baris: "PJ: Nama", "tenggat 2026-12-20" / "20/12/2026", "(7 hari)".
 */
export function uraiNotulen(teks: string): ButirNotulen[] {
  const baris = teks.split(/\r?\n/).map((b) => b.trim()).filter(Boolean);
  const berpoin = baris.filter((b) => /^(\d+[.)]|[-•*])\s+/.test(b));
  return (berpoin.length ? berpoin : baris.filter((b) => b.length >= 10)).map((b) => {
    let s = b.replace(/^(\d+[.)]|[-•*])\s+/, "");
    let pj: string | null = null, hari: number | null = null, tanggal: string | null = null;
    s = s.replace(/[([]?\s*tenggat\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\s*[)\]]?/i, (_, t: string) => {
      const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      tanggal = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : t;
      return "";
    });
    s = s.replace(/[([]\s*(\d{1,3})\s*hari\s*[)\]]/i, (_, h: string) => { hari = Number(h); return ""; });
    s = s.replace(/[([]?\s*PJ\s*[:\-]\s*([^;,)\]]+)[)\]]?/i, (_, n: string) => { pj = n.trim(); return ""; });
    return { teks: s.replace(/\s{2,}/g, " ").replace(/[\s;,.-]+$/, "").trim(), pj, hari, tanggal };
  }).filter((x) => x.teks.length >= 5);
}
