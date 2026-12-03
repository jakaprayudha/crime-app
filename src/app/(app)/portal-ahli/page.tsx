import Link from "next/link";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { LABEL_STATUS_AHLI, tenggatAktif } from "@/lib/ahli/layanan";
import { Lencana, Tabel } from "@/components/Ui";

/** A-04 / US-05: Ahli hanya melihat permintaan yang ditujukan kepadanya. */
export default async function PortalAhli() {
  const p = await bukaHalaman("/portal-ahli", ["AHLI"]);
  const daftar = await db.permintaanAhli.findMany({
    where: { ahli: { penggunaId: p.id }, status: { in: ["DIMINTA", "DITERIMA_AHLI", "PEMERIKSAAN_BAHAN", "PEMERIKSAAN_AHLI", "BAP_SELESAI"] } },
    include: { perkara: { select: { nomorLp: true } }, pertanyaan: true },
    orderBy: { dibuatPada: "desc" },
  });
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Portal Ahli</h1>
      <p className="text-sm text-slate-600">Anda hanya dapat membuka bahan yang dikirim kepada Anda. Setiap akses tercatat di log audit.</p>
      <Tabel kepala={["Perkara", "Status", "Tenggat", "Pertanyaan"]}>
        {daftar.map((x) => {
          const t = tenggatAktif(x);
          return (
            <tr key={x.id}>
              <td className="px-4 py-2"><Link className="underline" href={`/portal-ahli/${x.id}`}>{x.perkara.nomorLp}</Link><span className="block text-xs text-slate-500">Surat {x.nomorSurat}</span></td>
              <td className="px-4 py-2"><Lencana warna={x.status === "BAP_SELESAI" ? "hijau" : "biru"}>{LABEL_STATUS_AHLI[x.status]}</Lencana></td>
              <td className="px-4 py-2 text-xs">{t?.[1] ? `${t[0]}: ${fmtTanggal(t[1])}` : "—"}</td>
              <td className="px-4 py-2 text-xs">{x.pertanyaan.filter((q) => q.jawaban).length}/{x.pertanyaan.length} dijawab</td>
            </tr>
          );
        })}
        {daftar.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Belum ada permintaan.</td></tr>}
      </Tabel>
    </div>
  );
}

// OCR BAP Ahli berjalan setelah respons (after()) dalam batas durasi fungsi (Vercel: maks. 300 detik)
export const maxDuration = 300;
