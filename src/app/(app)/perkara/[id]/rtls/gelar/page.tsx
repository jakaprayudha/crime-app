import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, konfigurasiUntukRoom, wherePerkara } from "@/lib/akses";
import { isoTanggal } from "@/lib/rtls/layanan";
import { Kartu } from "@/components/Ui";
import { FormGelar } from "./FormGelar";

export default async function RtlsDariGelar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/rtls/gelar`, ["PENYIDIK", "KANIT"]);
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] }, include: { unit: true } });
  if (!perkara || !(await bolehUbahPerkara(p, perkara))) notFound();
  const [anggota, notulen, konfig] = await Promise.all([
    db.pengguna.findMany({ where: { roomId: perkara.unitId ?? "-", aktif: true, peran: { in: ["PENYIDIK", "KANIT"] } }, orderBy: { nama: "asc" } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF", jenisKode: "NOTULEN_GELAR" } }),
    perkara.unit ? konfigurasiUntukRoom(perkara.unit) : null,
  ]);
  let awal = new Date(Date.now() + (konfig?.konfig.tenggatRtlsHari ?? 14) * 86_400_000);
  if (perkara.targetP21 && awal > perkara.targetP21) awal = perkara.targetP21;
  return (
    <div className="max-w-5xl space-y-4">
      <Link href={`/perkara/${id}/rtls`} className="text-sm underline">← RTLS</Link>
      <h1 className="text-2xl font-semibold">RTLS massal dari notulen gelar (R-06)</h1>
      <Kartu>
        <FormGelar perkaraId={id} anggota={anggota.map((u) => [u.id, u.nama])} notulen={notulen.map((d) => [d.id, d.judul])} tenggatAwal={isoTanggal(awal)} maks={perkara.targetP21 ? isoTanggal(perkara.targetP21) : null} />
        <p className="mt-2 text-xs text-slate-500">Semua tindakan dibuat bersumber &ldquo;arahan gelar&rdquo; dan tetap menunggu persetujuan atasan. Bila satu arahan tidak valid, tidak ada yang dibuat.</p>
      </Kartu>
    </div>
  );
}
