/**
 * Mode demo (MVP): halaman login menampilkan akun contoh dan bisa masuk sekali klik tanpa sandi & 2FA.
 * Aktif otomatis saat `next dev` dan di Vercel (deploy demo dengan data contoh); di server lain HANYA jika
 * MODE_DEMO="true". MODE_DEMO="false" mematikannya di mana pun — WAJIB untuk server berisi data perkara sungguhan.
 */
import { db } from "@/lib/db";
import { LABEL_PERAN } from "@/lib/peran";
import { envBool } from "@/lib/env";

export function modeDemo() {
  return envBool("MODE_DEMO", process.env.NODE_ENV === "development" || !!process.env.VERCEL);
}

/** Akun contoh dari seed, urut sesuai alur kerja; hanya akun ini yang bisa dipakai masuk cepat. */
export const AKUN_DEMO: { nrp: string; label: string; ket: string }[] = [
  { nrp: "penyidik", label: "Penyidik", ket: "Input perkara, berkas, kronologis, RTLS" },
  { nrp: "kanit", label: "Kanit", ket: "Setujui RTLS, pantau unit" },
  { nrp: "kasubdit", label: "Kasubdit", ket: "Triase, persetujuan Ahli, RJ/SP3" },
  { nrp: "direktur", label: "Direktur", ket: "Pantau seluruh direktorat" },
  { nrp: "wassidik", label: "Wassidik", ket: "Pengawasan lintas room (baca)" },
  { nrp: "mindik", label: "Mindik", ket: "Administrasi & penomoran surat" },
  { nrp: "ahli", label: "Ahli", ket: "Portal Ahli: bahan & BAP Ahli" },
  { nrp: "tim-hukum", label: "Tim hukum", ket: "Kelola basis data hukum" },
  { nrp: "penyidik-um", label: "Penyidik Tipidum", ket: "Penyidik room Dit Tipidum" },
  { nrp: "penyidik-pmj", label: "Penyidik Polda", ket: "Penyidik Polda Metro Jaya" },
];

export async function daftarAkunDemo() {
  const p = await db.pengguna.findMany({ where: { nrp: { in: AKUN_DEMO.map((a) => a.nrp) }, aktif: true }, select: { nrp: true, nama: true, peran: true } });
  return AKUN_DEMO.flatMap((a) => {
    const x = p.find((y) => y.nrp === a.nrp);
    return x ? [{ nrp: x.nrp, nama: x.nama, label: a.label, peran: LABEL_PERAN[x.peran], ket: a.ket }] : [];
  });
}
