import type { PasalVersi, UnsurPasal } from "@prisma/client";
import { Area, Centang, Isian } from "@/components/FormAksi";
import { isoTanggal } from "@/lib/hukum/form";

/** Isian satu versi pasal — dipakai untuk pasal baru dan ubah draf. */
export function IsianVersi({ v }: { v?: PasalVersi & { unsur: UnsurPasal[] } }) {
  const s = (x: bigint | number | null | undefined) => (x == null ? "" : String(x));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Isian label="Nama tindak pidana" name="judul" defaultValue={v?.judul} required /></div>
      <div className="sm:col-span-2"><Area label="Rumusan pasal" name="rumusan" rows={4} defaultValue={v?.rumusan} required /></div>
      <div className="sm:col-span-2"><Area label="Unsur-unsur (satu per baris)" name="unsur" rows={5} defaultValue={v?.unsur.map((u) => u.teks).join("\n")} required /></div>
      <div className="flex gap-6 sm:col-span-2">
        <Centang label="Pidana mati" name="pidanaMati" defaultChecked={v?.pidanaMati} />
        <Centang label="Penjara seumur hidup" name="seumurHidup" defaultChecked={v?.seumurHidup} />
      </div>
      <Isian label="Penjara minimum (bulan)" name="penjaraMinBulan" type="number" min={0} defaultValue={s(v?.penjaraMinBulan)} />
      <Isian label="Penjara maksimum (bulan)" name="penjaraMaksBulan" type="number" min={0} defaultValue={s(v?.penjaraMaksBulan)} />
      <Isian label="Denda kategori minimum (1–8)" name="kategoriDendaMin" type="number" min={1} max={8} defaultValue={s(v?.kategoriDendaMin)} />
      <Isian label="Denda kategori maksimum (1–8)" name="kategoriDendaMaks" type="number" min={1} max={8} defaultValue={s(v?.kategoriDendaMaks)} />
      <Isian label="Denda minimum (Rp, UU khusus/KUHP lama)" name="dendaMinRupiah" inputMode="numeric" defaultValue={s(v?.dendaMinRupiah)} />
      <Isian label="Denda maksimum (Rp, UU khusus/KUHP lama)" name="dendaMaksRupiah" inputMode="numeric" defaultValue={s(v?.dendaMaksRupiah)} />
      <div className="sm:col-span-2"><Isian label="Catatan ancaman" name="catatanAncaman" defaultValue={v?.catatanAncaman ?? ""} /></div>
      <div className="sm:col-span-2"><Isian label="Saran jenis Ahli (pisahkan koma)" name="ahliSaran" defaultValue={v?.ahliSaran.join(", ")} /></div>
      <div className="sm:col-span-2"><Isian label="Catatan verifikasi" name="catatan" defaultValue={v?.catatan ?? ""} /></div>
      <Isian label="Rencana berlaku mulai" name="berlakuMulai" type="date" defaultValue={v ? isoTanggal(v.berlakuMulai) : ""} required />
    </div>
  );
}
