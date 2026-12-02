import { bukaHalaman } from "@/lib/sesi";
import { peranDenganHak } from "@/lib/matriks-akses";
import { cariLabelAksi } from "@/app/(app)/perkara/[id]/barang-bukti/actions";

/** Pindai/cari label barang bukti: kamera ponsel membuka /bb/<label> langsung dari QR; di sini label bisa diketik. */
export default async function CariLabel() {
  await bukaHalaman("/bb", peranDenganHak("BARANG_BUKTI", "L").filter((x) => x !== "AHLI"));
  return (
    <div className="max-w-md space-y-3">
      <h1 className="text-2xl font-semibold">Pindai label barang bukti</h1>
      <p className="text-sm text-slate-600">Arahkan kamera ponsel ke QR pada label — tautan akan membuka halaman serah terima. Atau ketik label:</p>
      <form action={cariLabelAksi} className="flex gap-2">
        <input name="label" required placeholder="BB-…" className="flex-1 rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase" />
        <button className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white">Buka</button>
      </form>
    </div>
  );
}
