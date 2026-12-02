import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, wherePerkara } from "@/lib/akses";
import { peranDenganHak } from "@/lib/matriks-akses";
import { PENANDA_DRAF } from "@/lib/otomasi/resume";
import { Area, FormAksi } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { drafOtomatisAksi, finalkanAksi, simpanDrafAksi } from "../otomasi-actions";

/** B-09: draf resume otomatis dari matriks unsur → diedit penyidik → difinalkan menjadi dokumen berkas. */
export default async function HalamanResume({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/resume`, peranDenganHak("BERKAS", "L").filter((x) => x !== "MINDIK"));
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } });
  if (!perkara) notFound();
  const [ubah, draf] = await Promise.all([bolehUbahPerkara(p, perkara), db.drafResume.findMany({ where: { perkaraId: id }, orderBy: { versi: "desc" } })]);
  const kini = draf[0];
  const masihDraf = !!kini && (kini.otomatis || kini.isi.includes(PENANDA_DRAF) || kini.isi.includes("[lengkapi") || kini.isi.includes("[Penyidik menyimpulkan"));
  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
        <h1 className="text-2xl font-semibold">Resume penyidik</h1>
        <p className="text-sm text-slate-600">Draf disusun otomatis dari kronologis, matriks unsur, pendapat Ahli, barang bukti, dan penahanan. <Lencana warna="kuning">saran</Lencana> Penyidik wajib meninjau dan melengkapi analisis.</p>
      </div>
      {ubah && <FormAksi aksi={drafOtomatisAksi} tombol={kini ? "Susun ulang draf otomatis (versi baru)" : "Susun draf otomatis"} varian="sekunder" className="max-w-sm"><input type="hidden" name="perkaraId" value={id} /></FormAksi>}
      {kini ? (
        <Kartu judul={<>Versi {kini.versi} {kini.otomatis ? <Lencana warna="kuning">draf otomatis</Lencana> : <Lencana>diedit penyidik</Lencana>} {kini.final && <Lencana warna="hijau">final</Lencana>}</>}>
          {kini.final ? (
            <p className="text-sm">Difinalkan menjadi dokumen berkas: {kini.dokumenId && <Link className="underline" href={`/perkara/${id}/dokumen/${kini.dokumenId}`}>buka</Link>}</p>
          ) : null}
          {ubah && !kini.final ? (
            <div className="space-y-3">
              <FormAksi aksi={simpanDrafAksi} tombol="Simpan sebagai versi baru" varian="sekunder" className="space-y-2">
                <input type="hidden" name="perkaraId" value={id} />
                <Area label="Isi resume" name="isi" rows={28} defaultValue={kini.isi} />
              </FormAksi>
              {masihDraf && <Peringatan>Sebelum difinalkan: simpan hasil tinjauan Anda, hapus penanda &ldquo;DRAF OTOMATIS&rdquo;, dan lengkapi bagian bertanda [ … ].</Peringatan>}
              <FormAksi aksi={finalkanAksi} tombol="Finalkan → PDF ke berkas" className="max-w-xs" konfirmasi="Finalkan resume versi ini? PDF akan masuk ke berkas bagian 9.">
                <input type="hidden" name="perkaraId" value={id} /><input type="hidden" name="drafId" value={kini.id} />
              </FormAksi>
            </div>
          ) : !kini.final && <pre className="whitespace-pre-wrap text-sm">{kini.isi}</pre>}
        </Kartu>
      ) : <p className="text-sm text-slate-500">Belum ada draf resume.</p>}
      {draf.length > 1 && <p className="text-xs text-slate-500">Riwayat: {draf.map((d) => `v${d.versi}${d.otomatis ? " (otomatis)" : ""}${d.final ? " (final)" : ""}`).join(" · ")}</p>}
    </div>
  );
}
