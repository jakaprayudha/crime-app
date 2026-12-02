/**
 * Penyamaran data pribadi sebelum teks BAP dikirim ke layanan AI eksternal (UU PDP & kerahasiaan penyidikan).
 * Nama pihak perkara, nama setelah label "Nama :", NIK, nomor telepon, email, nomor rekening/kartu, tanggal lahir,
 * dan baris alamat diganti token ([PIHAK_1], [NIK_1], …). Peta token → nilai asli hanya disimpan di memori server
 * untuk mengembalikan kutipan; tidak pernah dikirim ke AI dan tidak dicatat di log.
 */

export type HasilSamaran = { teks: string; peta: Map<string, string>; jumlah: Record<string, number> };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function samarkan(teks: string, namaPihak: string[]): HasilSamaran {
  const peta = new Map<string, string>(); // token → asli
  const balik = new Map<string, string>(); // asli (lowercase) → token
  const jumlah: Record<string, number> = {};
  const token = (jenis: string, asli: string) => {
    const kunci = `${jenis}:${asli.toLowerCase().replace(/\s+/g, " ").trim()}`;
    const ada = balik.get(kunci);
    if (ada) return ada;
    jumlah[jenis] = (jumlah[jenis] ?? 0) + 1;
    const t = `[${jenis}_${jumlah[jenis]}]`;
    peta.set(t, asli.trim());
    balik.set(kunci, t);
    return t;
  };

  let s = teks;
  // 1. Baris identitas berlabel (nilai satu baris penuh)
  s = s.replace(/^(\s*(?:\d+\s*[.)]\s*)?alamat(?:\s+\w+)?\s*:\s*)(.+)$/gim, (_, l: string, v: string) => l + token("ALAMAT", v));
  s = s.replace(/^(\s*(?:\d+\s*[.)]\s*)?tempat[\s/,]*(?:tgl|tanggal)\.?\s*lahir\s*:\s*)(.+)$/gim, (_, l: string, v: string) => l + token("TTL", v));
  // Nama setelah label (terperiksa, ayah/ibu, dll.) → ikut dicocokkan sebagai nama di seluruh teks
  const namaLabel: string[] = [];
  s.replace(/^\s*(?:\d+\s*[.)]\s*)?nama(?:\s+(?:lengkap|ayah|ibu|panggilan|alias))?\s*:\s*([^\n,;:]{2,60})$/gim, (_, v: string) => { namaLabel.push(v.trim()); return ""; });

  // 2. Nama orang/korporasi: frasa lengkap dulu, lalu bagian nama ≥ 4 huruf (mis. "Wahyu" saja)
  const semuaNama = [...new Set([...namaPihak, ...namaLabel].map((n) => n.replace(/\s+/g, " ").trim()).filter((n) => n.length >= 3))].sort((a, b) => b.length - a.length);
  const tokenNama = new Map(semuaNama.map((n) => [n, token("PIHAK", n)]));
  for (const n of semuaNama) s = s.replace(new RegExp(`(?<![\\p{L}\\[])${esc(n)}(?![\\p{L}])`, "giu"), tokenNama.get(n)!);
  const UMUM = new Set(["saksi", "tersangka", "korban", "pelapor", "saudara", "bapak", "ibu", "nama", "jalan", "bank", "indonesia", "jakarta"]);
  for (const n of semuaNama) {
    const t = tokenNama.get(n)!;
    // Hanya bagian berhuruf kapital (nama diri): "Wahyu" disamarkan, kata biasa seperti "palsu" tidak
    for (const bagian of n.split(/\s+/).filter((b) => b.length >= 4 && !UMUM.has(b.toLowerCase()) && /^\p{Lu}\p{Ll}+$/u.test(b)))
      s = s.replace(new RegExp(`(?<![\\p{L}\\[_])${esc(bagian)}(?![\\p{L}\\]])`, "gu"), t);
  }

  // 3. Pengenal angka & kontak
  s = s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => token("EMAIL", m));
  s = s.replace(/(?<!\d)\d{16}(?!\d)/g, (m) => token("NIK", m)); // NIK / nomor kartu 16 digit
  s = s.replace(/(?<![\w\d])(?:\+62|62|0)8\d{1,3}[\s-]?\d{3,4}[\s-]?\d{3,5}(?!\d)/g, (m) => token("TELEPON", m));
  // Nomor rekening: angka 8–20 digit (boleh bertanda pisah) — kecuali nominal rupiah ("Rp 750.000.000")
  s = s.replace(/(?<!rp\.?\s?)(?<![\d.,])\d(?:[\d -]{6,22})\d(?![\d.,]*\s*(?:juta|ribu|miliar))/gi, (m) => (m.replace(/\D/g, "").length >= 8 ? token("REKENING", m) : m));

  return { teks: s, peta, jumlah };
}

/** Kembalikan token ke nilai aslinya (untuk kutipan yang disimpan & ditampilkan di server). */
export function pulihkan(teks: string, peta: Map<string, string>) {
  return teks.replace(/\[(PIHAK|NIK|TELEPON|EMAIL|REKENING|ALAMAT|TTL)_\d+\]/g, (t) => peta.get(t) ?? t);
}
