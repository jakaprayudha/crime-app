import Link from "next/link";
import { bukaHalaman } from "@/lib/sesi";
import { perkaraPendukung } from "@/lib/lintas/pendukung";
import { Tabel } from "@/components/Ui";

/** RM-04: perkara di mana room Anda menjadi room pendukung (akses baca terbatas). */
export default async function DaftarPendukung() {
  const p = await bukaHalaman("/pendukung", ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR"]);
  const daftar = await perkaraPendukung(p);
  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-2xl font-semibold">Perkara pendukung (lintas room)</h1>
      <p className="text-sm text-slate-600">Room Anda ditetapkan sistem sebagai room pendukung. Akses hanya baca pada bagian berkas tertentu dan setiap akses tercatat.</p>
      <Tabel kepala={["Nomor LP", "Perkara", "Room utama"]}>
        {daftar.map((x) => <tr key={x.id}><td className="px-4 py-2 font-mono text-xs"><Link className="underline" href={`/pendukung/${x.id}`}>{x.nomorLp}</Link></td><td className="px-4 py-2">{x.judul}</td><td className="px-4 py-2 text-xs">{x.unit?.nama ?? "—"}</td></tr>)}
        {daftar.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-500">Tidak ada.</td></tr>}
      </Tabel>
    </div>
  );
}
