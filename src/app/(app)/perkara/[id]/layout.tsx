import { sesiAktifAtauArahkan } from "@/lib/sesi";
import { punyaHak } from "@/lib/matriks-akses";
import { PERAN_AHLI_PERKARA } from "@/lib/peran";
import { TabPerkara } from "./TabPerkara";

export default async function LayoutPerkara({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = (await sesiAktifAtauArahkan()).pengguna;
  const tab: [string, string][] = [[`/perkara/${id}`, "Ringkasan"], [`/perkara/${id}/berkas`, "Berkas"]];
  if (punyaHak(p.peran, "KRONOLOGIS", "L") && p.peran !== "AHLI") tab.push([`/perkara/${id}/kronologis`, "Kronologis"]);
  if (punyaHak(p.peran, "BERKAS", "L") && p.peran !== "MINDIK") tab.push([`/perkara/${id}/kelengkapan`, "Kelengkapan"]);
  if (punyaHak(p.peran, "BERKAS", "L") && p.peran !== "MINDIK") tab.push([`/perkara/${id}/resume`, "Resume"]);
  if (punyaHak(p.peran, "RTLS", "L")) tab.push([`/perkara/${id}/rtls`, "RTLS"]);
  if (punyaHak(p.peran, "TAHANAN", "L")) tab.push([`/perkara/${id}/tahanan`, "Tahanan"]);
  if (["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"].includes(p.peran)) tab.push([`/perkara/${id}/hak`, "Hak pihak"]);
  if (["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"].includes(p.peran)) tab.push([`/perkara/${id}/penutupan`, "Penutupan"]);
  if (["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"].includes(p.peran)) tab.push([`/perkara/${id}/integrasi`, "Integrasi"]);
  if (PERAN_AHLI_PERKARA.includes(p.peran)) tab.push([`/perkara/${id}/ahli`, "Ahli"]);
  if (punyaHak(p.peran, "BARANG_BUKTI", "L") && p.peran !== "AHLI") tab.push([`/perkara/${id}/barang-bukti`, "Barang bukti"]);
  return (
    <div>
      <TabPerkara id={id} tab={tab} />
      {children}
    </div>
  );
}

// OCR & screening BAP berjalan setelah respons (after()) dalam batas durasi fungsi (Vercel: maks. 300 detik)
export const maxDuration = 300;
