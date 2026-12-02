import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { catatAudit } from "@/lib/audit";
import { peranDenganHak } from "@/lib/matriks-akses";
import { hakBb, LABEL_STATUS_BB } from "@/lib/barang-bukti/layanan";
import { FormAksi } from "@/components/FormAksi";
import { Kartu, Lencana } from "@/components/Ui";
import { terimaAksi } from "@/app/(app)/perkara/[id]/barang-bukti/actions";

/** Halaman tujuan QR: menampilkan barang bukti; bila ada serah terima untuk pengguna ini, label dari QR mengonfirmasi penerimaan. */
export default async function PindaiLabel({ params }: { params: Promise<{ label: string }> }) {
  const label = decodeURIComponent((await params).label).toUpperCase();
  const p = await bukaHalaman(`/bb/${label}`, peranDenganHak("BARANG_BUKTI", "L").filter((x) => x !== "AHLI"));
  const bb = await db.barangBukti.findUnique({ where: { label }, include: { perkara: true, mutasi: { where: { status: "MENUNGGU_PENERIMA", keId: p.id } } } });
  if (!bb || !(await hakBb(p, bb.perkaraId)).perkara) {
    await catatAudit({ aksi: "BB_PINDAI_DITOLAK", penggunaId: p.id, detail: { label: label.slice(0, 40) } });
    notFound();
  }
  await catatAudit({ aksi: "BB_DIPINDAI", penggunaId: p.id, objekJenis: "BarangBukti", objekId: bb.id });
  const tunggu = bb.mutasi[0];
  return (
    <div className="max-w-md space-y-4">
      <div>
        <p className="font-mono text-xs text-slate-500">{bb.perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">{bb.nama}</h1>
        <p className="text-sm"><span className="font-mono">{bb.label}</span> · <Lencana>{LABEL_STATUS_BB[bb.status]}</Lencana></p>
      </div>
      {tunggu ? (
        <Kartu judul="Serah terima kepada Anda">
          <p className="mb-3 text-sm">Label dari QR cocok dengan barang yang diserahkan kepada Anda. Konfirmasi setelah barang fisik Anda terima dan periksa.</p>
          <FormAksi aksi={terimaAksi} tombol="Terima barang bukti">
            <input type="hidden" name="perkaraId" value={bb.perkaraId} /><input type="hidden" name="bbId" value={bb.id} />
            <input type="hidden" name="mutasiId" value={tunggu.id} /><input type="hidden" name="label" value={bb.label} />
          </FormAksi>
        </Kartu>
      ) : <p className="text-sm text-slate-600">Tidak ada serah terima yang menunggu konfirmasi Anda untuk barang ini.</p>}
      <Link className="text-sm underline" href={`/perkara/${bb.perkaraId}/barang-bukti/${bb.id}`}>Buka detail & rantai penguasaan</Link>
    </div>
  );
}
