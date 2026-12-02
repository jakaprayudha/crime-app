import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_HUKUM } from "@/lib/peran";
import { kategoriDendaBerlaku } from "@/lib/hukum/versi";
import { pidanaAlternatif, teksAncaman } from "@/lib/hukum/ancaman";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { isoTanggal, hariIniWib } from "@/lib/hukum/form";
import { FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { IsianVersi } from "../IsianVersi";
import { buatDrafPasal, hapusDrafPasal, simpanDrafPasal, terbitkanPasal } from "../../actions";

export default async function DetailPasal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ versi?: string }> }) {
  const { id } = await params;
  const { versi: pilihVersi } = await searchParams;
  const p = await bukaHalaman(`/aturan/pasal/${id}`, PERAN_LIHAT_HUKUM);
  const kelola = PERAN_KELOLA_HUKUM.includes(p.peran);
  const pasal = await db.pasal.findUnique({
    where: { id },
    include: {
      uu: true,
      versi: { orderBy: { versi: "desc" }, include: { unsur: { orderBy: { urutan: "asc" } } } },
      sebagaiLama: { include: { pasalBaru: { include: { uu: true } } } },
      sebagaiBaru: { include: { pasalLama: { include: { uu: true } } } },
    },
  });
  if (!pasal) notFound();
  const sekarang = new Date();
  const berlaku = pasal.versi.filter((v) => v.status === "TERBIT" && v.berlakuMulai <= sekarang).sort((a, b) => +b.berlakuMulai - +a.berlakuMulai)[0];
  const v = pasal.versi.find((x) => x.id === pilihVersi) ?? berlaku ?? pasal.versi[0];
  const draf = pasal.versi.find((x) => x.status === "DRAF");
  const denda = await kategoriDendaBerlaku();
  const pengguna = new Map((await db.pengguna.findMany({ where: { id: { in: pasal.versi.flatMap((x) => [x.diterbitkanOlehId ?? "", x.dibuatOlehId ?? ""]) } } })).map((u) => [u.id, u.nama]));
  const pasangan = [
    ...pasal.sebagaiBaru.filter((m) => m.aktif).map((m) => ({ id: m.pasalLama.id, teks: `Pasal ${m.pasalLama.nomor} ${m.pasalLama.uu.singkatan}` })),
    ...pasal.sebagaiLama.filter((m) => m.aktif).map((m) => ({ id: m.pasalBaru.id, teks: `Pasal ${m.pasalBaru.nomor} ${m.pasalBaru.uu.singkatan}` })),
  ];
  const adaTerbit = pasal.versi.some((x) => x.status === "TERBIT");

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <p className="text-sm text-slate-500">{pasal.uu.singkatan} · {pasal.uu.nomor}</p>
        <h1 className="text-2xl font-semibold">Pasal {pasal.nomor} — {v.judul}</h1>
        {pasangan.length > 0 && (
          <p className="text-sm text-slate-600">
            Padanan: {pasangan.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link className="underline" href={`/aturan/pasal/${x.id}`}>{x.teks}</Link></span>)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {pasal.versi.map((x) => (
          <Link key={x.id} href={`/aturan/pasal/${id}?versi=${x.id}`} className={`rounded-lg px-2.5 py-1 ring-1 ${x.id === v.id ? "bg-brand-600 text-white ring-brand-600" : "ring-slate-300"}`}>
            v{x.versi} · {x.status === "DRAF" ? "draf" : x.berlakuMulai > sekarang ? `terjadwal ${fmtTanggal(x.berlakuMulai)}` : x.id === berlaku?.id ? "berlaku" : "lama"}
          </Link>
        ))}
      </div>

      {v.status === "DRAF" && kelola ? (
        <>
          <Kartu judul={`Ubah draf versi ${v.versi}`}>
            <FormAksi aksi={simpanDrafPasal} tombol="Simpan draf">
              <input type="hidden" name="versiId" value={v.id} />
              <IsianVersi v={v} />
            </FormAksi>
          </Kartu>
          <Kartu judul="Terbitkan">
            <p className="mb-3 text-sm text-slate-600">
              Setelah terbit, versi ini tidak dapat diubah. {adaTerbit ? "Tanggal berlaku tidak boleh di masa lalu." : "Versi pertama boleh berlaku sejak tanggal UU berlaku."}
            </p>
            <FormAksi aksi={terbitkanPasal} tombol="Terbitkan versi" className="flex flex-wrap items-end gap-3" varian="sekunder">
              <input type="hidden" name="versiId" value={v.id} />
              <Isian label="Berlaku mulai" name="berlakuMulai" type="date" defaultValue={isoTanggal(adaTerbit && v.berlakuMulai < hariIniWib() ? hariIniWib() : v.berlakuMulai)} required />
            </FormAksi>
            <div className="mt-3">
              <FormAksi aksi={hapusDrafPasal} tombol="Hapus draf" varian="bahaya" className="" konfirmasi="Hapus draf ini?">
                <input type="hidden" name="versiId" value={v.id} />
              </FormAksi>
            </div>
          </Kartu>
        </>
      ) : (
        <Kartu
          judul={<>Versi {v.versi} {v.status === "DRAF" ? <Lencana warna="kuning">draf</Lencana> : <Lencana warna="hijau">terbit</Lencana>}</>}
          aksi={kelola && !draf ? (
            <FormAksi aksi={buatDrafPasal} tombol="Buat versi baru" varian="sekunder" className="">
              <input type="hidden" name="pasalId" value={pasal.id} />
            </FormAksi>
          ) : undefined}
        >
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-slate-500">Berlaku mulai</dt><dd>{fmtTanggal(v.berlakuMulai)}</dd>
            <dt className="text-slate-500">Rumusan</dt><dd className="whitespace-pre-line">{v.rumusan}</dd>
            <dt className="text-slate-500">Unsur</dt>
            <dd><ol className="list-decimal pl-5">{v.unsur.map((u) => <li key={u.id}>{u.teks}</li>)}</ol></dd>
            <dt className="text-slate-500">Ancaman</dt><dd>{teksAncaman(v, denda?.nominal)}</dd>
            {pidanaAlternatif(v, pasal.uuKode).length > 0 && (<><dt className="text-slate-500">Kemungkinan pidana</dt><dd>{pidanaAlternatif(v, pasal.uuKode).join(", ")} (saran)</dd></>)}
            <dt className="text-slate-500">Saran Ahli</dt><dd>{v.ahliSaran.join(", ") || "—"}</dd>
            <dt className="text-slate-500">Diterbitkan</dt>
            <dd>{v.diterbitkanPada ? `${v.diterbitkanPada.toLocaleString("id-ID")} oleh ${pengguna.get(v.diterbitkanOlehId ?? "") ?? "pemuat data awal"}` : "—"}</dd>
          </dl>
          {v.catatan && <div className="mt-3"><Peringatan>{v.catatan}</Peringatan></div>}
        </Kartu>
      )}
    </div>
  );
}
