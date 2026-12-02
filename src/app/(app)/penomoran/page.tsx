import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_PENOMORAN } from "@/lib/peran";
import { direktoratDari, JENIS_SURAT, singkatanSatuan, terapkanFormat, TOKEN_FORMAT } from "@/lib/penomoran";
import { FormFormat } from "./FormFormat";

export default async function HalamanPenomoran() {
  const p = await bukaHalaman("/penomoran", PERAN_PENOMORAN);
  const dit = p.roomId ? await direktoratDari(p.roomId) : null;
  if (!dit) return <p className="text-sm text-slate-600">Anda belum ditempatkan di direktorat.</p>;

  const tahun = new Date().getFullYear();
  const format = await db.formatNomorSurat.findMany({
    where: { direktoratId: dit.id },
    include: { penghitung: { where: { tahun } } },
  });
  const urut = JENIS_SURAT.map((j) => ({ j, f: format.find((x) => x.jenisSurat === j.kode) })).filter((x) => x.f);

  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Penomoran surat</h1>
        <p className="text-sm text-slate-600">
          {dit.nama} · nomor dimulai dari 1 setiap tahun. Token: <code className="text-xs">{TOKEN_FORMAT.join(" ")}</code>
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Jenis surat</th>
              <th className="px-4 py-2">Format</th>
              <th className="px-4 py-2">Terpakai {tahun}</th>
              <th className="px-4 py-2">Nomor berikutnya</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {urut.map(({ j, f }) => {
              const terakhir = f!.penghitung[0]?.terakhir ?? 0;
              return (
                <tr key={j.kode}>
                  <td className="px-4 py-2">{j.label}</td>
                  <td className="px-4 py-2"><FormFormat id={f!.id} format={f!.format} /></td>
                  <td className="px-4 py-2">{terakhir}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs">{terapkanFormat(f!.format, terakhir + 1, new Date(), singkatanSatuan(dit))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
