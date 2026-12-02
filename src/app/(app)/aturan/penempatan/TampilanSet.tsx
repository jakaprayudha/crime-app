import type { AturanPenempatan, SetAturanPenempatan } from "@prisma/client";
import { FormAksi } from "@/components/FormAksi";
import { Lencana, Tabel } from "@/components/Ui";
import { hapusAturan } from "../actions";

export const LABEL_SINYAL: Record<string, string> = {
  UU: "Pasal dari UU", PASAL: "Pasal tertentu", KATA_KUNCI: "Kata kunci di uraian", BUKTI_ELEKTRONIK: "Bukti elektronik sarana utama",
  PIHAK_ANAK: "Korban/tersangka anak", KORBAN_KEKERASAN_SEKSUAL: "Korban kekerasan seksual", PENYELENGGARA_NEGARA: "Tersangka penyelenggara negara",
  TERSANGKA_KORPORASI: "Tersangka korporasi", ALIRAN_DANA: "Indikasi aliran dana", KERUGIAN_MIN: "Kerugian minimum (Rp)",
};

export function TampilanSet({ set, bisaUbah }: { set: SetAturanPenempatan & { aturan: AturanPenempatan[] }; bisaUbah: boolean }) {
  const urut = [...set.aturan].sort((a, b) => a.jenisRoom.localeCompare(b.jenisRoom) || b.bobot - a.bobot);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Skor cukup <b>{set.skorCukup}</b> · ambang keyakinan <b>{Math.round(set.ambangKeyakinan * 100)}%</b> (di bawahnya → triase) · skor
        room pendukung minimal <b>{set.skorPendukungMin}</b>
      </p>
      <Tabel kepala={["Room tujuan", "Peran", "Sinyal", "Nilai", "Bobot", "Keterangan", ""]}>
        {urut.map((a) => (
          <tr key={a.id}>
            <td className="px-4 py-2 font-mono text-xs">{a.jenisRoom}</td>
            <td className="px-4 py-2">{a.peranRoom === "UTAMA" ? <Lencana warna="biru">utama</Lencana> : <Lencana>pendukung</Lencana>}</td>
            <td className="px-4 py-2 text-xs">{LABEL_SINYAL[a.jenisSinyal]}</td>
            <td className="max-w-xs break-words px-4 py-2 font-mono text-xs">{a.nilai}</td>
            <td className="px-4 py-2">+{a.bobot}</td>
            <td className="px-4 py-2 text-xs text-slate-600">{a.keterangan}</td>
            <td className="px-4 py-2">
              {bisaUbah && (
                <FormAksi aksi={hapusAturan} tombol="Hapus" varian="bahaya" className="">
                  <input type="hidden" name="id" value={a.id} />
                </FormAksi>
              )}
            </td>
          </tr>
        ))}
      </Tabel>
    </div>
  );
}
