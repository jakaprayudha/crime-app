import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { peranDenganHak } from "@/lib/matriks-akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { hakBb } from "@/lib/barang-bukti/layanan";
import { qrLabel } from "@/lib/barang-bukti/qr";

/** Label cetak (BB-01): QR berisi URL pindai, label, perkara, dan ringkasan barang — tanpa nama pihak. */
export default async function LabelBb({ params }: { params: Promise<{ id: string; bbId: string }> }) {
  const { id, bbId } = await params;
  const p = await bukaHalaman(`/perkara/${id}/barang-bukti/${bbId}/label`, peranDenganHak("BARANG_BUKTI", "L").filter((x) => x !== "AHLI"));
  const h = await hakBb(p, id);
  const bb = h.perkara ? await db.barangBukti.findFirst({ where: { id: bbId, perkaraId: id }, include: { kategori: true } }) : null;
  if (!bb || !h.perkara) notFound();
  const qr = await qrLabel(bb.label);
  await catatAudit({ aksi: "BB_LABEL_DICETAK", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bb.id });
  return (
    <div className="space-y-4">
      <div className="skema-asli inline-block w-80 rounded-lg border-2 border-black bg-white p-4 text-black" data-label={bb.label}>
        <p className="text-xs font-bold uppercase">Barang bukti</p>
        <div className="mx-auto my-2 w-48" dangerouslySetInnerHTML={{ __html: qr.svg }} />
        <p className="text-center font-mono text-lg font-bold">{bb.label}</p>
        <p className="mt-1 text-xs">{h.perkara.nomorLp}</p>
        <p className="text-xs">{bb.nama} · {bb.jumlah}</p>
        <p className="text-xs">Disita {fmtTanggal(bb.disitaPada)}{bb.kategori.khusus && ` · ⚠ ${bb.kategori.nama}`}</p>
      </div>
      <p className="text-xs text-slate-500 print:hidden">Cetak halaman ini (Ctrl/Cmd + P) dan tempelkan pada barang/kemasan. QR membuka {qr.url}</p>
    </div>
  );
}
