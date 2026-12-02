import Link from "next/link";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_KELOLA_HUKUM, PERAN_LIHAT_ATURAN_PENEMPATAN } from "@/lib/peran";
import { setAturanBerlaku } from "@/lib/hukum/versi";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { FormAksi } from "@/components/FormAksi";
import { Kartu, Lencana } from "@/components/Ui";
import { buatDrafAturan } from "../actions";
import { TampilanSet } from "./TampilanSet";
import { FormSimulasi } from "./FormSimulasi";

export default async function AturanPenempatan() {
  const p = await bukaHalaman("/aturan/penempatan", PERAN_LIHAT_ATURAN_PENEMPATAN);
  const kelola = PERAN_KELOLA_HUKUM.includes(p.peran);
  const [berlaku, semua] = await Promise.all([setAturanBerlaku(), db.setAturanPenempatan.findMany({ orderBy: { versi: "desc" }, include: { _count: { select: { aturan: true, penempatan: true } } } })]);
  const draf = semua.find((s) => s.status === "DRAF");
  const sekarang = new Date();
  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Aturan penempatan room</h1>
        <p className="text-sm text-slate-600">
          Menentukan room perkara secara otomatis dari data perkara (RM-09, RM-12). Perubahan dibuat sebagai draf, disimulasikan, lalu
          diterbitkan dengan tanggal berlaku. Setiap penempatan mencatat versi aturan yang dipakai.
        </p>
      </div>
      <Kartu judul="Versi">
        <ul className="space-y-1 text-sm">
          {semua.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <Link href={`/aturan/penempatan/${s.id}`} className="underline">Versi {s.versi}</Link>
              {s.status === "DRAF" ? <Lencana warna="kuning">draf</Lencana> : s.id === berlaku?.id ? <Lencana warna="hijau">berlaku</Lencana> : s.berlakuMulai && s.berlakuMulai > sekarang ? <Lencana warna="biru">terjadwal</Lencana> : <Lencana>lama</Lencana>}
              <span className="text-slate-500">{s.berlakuMulai ? `sejak ${fmtTanggal(s.berlakuMulai)}` : ""} · {s._count.aturan} aturan · dipakai {s._count.penempatan} penempatan</span>
            </li>
          ))}
        </ul>
        {kelola && (
          <div className="mt-3">
            <FormAksi aksi={buatDrafAturan} tombol={draf ? `Lanjutkan draf versi ${draf.versi}` : "Buat draf dari versi berlaku"} varian="sekunder" className="" />
          </div>
        )}
      </Kartu>
      {berlaku && (
        <>
          <Kartu judul={`Versi ${berlaku.versi} (berlaku)`}><TampilanSet set={berlaku} bisaUbah={false} /></Kartu>
          <Kartu judul="Simulasi dengan versi berlaku"><FormSimulasi setId={berlaku.id} /></Kartu>
        </>
      )}
    </div>
  );
}
