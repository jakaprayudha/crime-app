import { bukaHalaman } from "@/lib/sesi";
import { PERAN_BUAT_PERKARA } from "@/lib/peran";
import { FormPerkara } from "../FormPerkara";
import { pihakKosong } from "@/lib/perkara/isian";

export default async function PerkaraBaru() {
  await bukaHalaman("/perkara/baru", PERAN_BUAT_PERKARA);
  const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Perkara baru</h1>
      <FormPerkara
        awal={{
          nomorLp: "", tanggalLp: hariIni, judul: "", uraian: "", tempusMulai: "", tempusSelesai: "", tempusPerkiraan: false,
          locusAlamat: "", locusKota: "", locusProvinsi: "", nilaiKerugian: "", buktiElektronikUtama: false, indikasiAliranDana: false,
          pasal: [], pihak: [pihakKosong("PELAPOR")],
        }}
      />
    </div>
  );
}
