import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { ambilPerkaraTerlihat, bolehUbahPerkara } from "@/lib/akses";
import { pasalUntukPerkara } from "@/lib/perkara/pasal-dto";
import { bukaNik } from "@/lib/nik";
import { catatAudit } from "@/lib/audit";
import { FormPerkara, type PasalIsian, type PihakIsian } from "../../FormPerkara";

const iso = (d: Date | null) => (d ? d.toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T") : "");
const isoTgl = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) : "");

export default async function UbahPerkara({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/ubah`);
  const terlihat = await ambilPerkaraTerlihat(p, id);
  if (!terlihat || !(await bolehUbahPerkara(p, terlihat))) notFound();
  const perkara = await db.perkara.findUniqueOrThrow({
    where: { id },
    include: { pihak: { orderBy: { urutan: "asc" } }, pasal: { orderBy: { urutan: "asc" }, include: { pasalVersi: { include: { pasal: true } }, pembandingVersi: { include: { pasal: true } } } } },
  });
  await catatAudit({ aksi: "LIHAT_DATA_PRIBADI", penggunaId: p.id, objekJenis: "Perkara", objekId: id, detail: { konteks: "formulir ubah (NIK terbuka)" } });

  const pasal: PasalIsian[] = [];
  for (const x of perkara.pasal) {
    // Pasal KUHP baru menjadi acuan; bila yang diterapkan KUHP lama, ambil pasangannya (pembanding)
    const baru = x.pasalVersi.pasal.uuKode === "KUHP_LAMA" ? x.pembandingVersi! : x.pasalVersi;
    const dto = await pasalUntukPerkara(baru.pasalId, perkara.tempusMulai);
    if (dto) pasal.push({ dto, diterapkan: x.diterapkan ?? "", alasanPeralihan: x.alasanPeralihan ?? "", juncto: x.juncto ?? "" });
  }
  const kunci = new Map(perkara.pihak.map((x) => [x.id, `k-${x.id}`]));
  const pihak: PihakIsian[] = perkara.pihak.map((x) => ({
    kunci: kunci.get(x.id)!, id: x.id, peran: x.peran, jenis: x.jenis, nama: x.nama, nik: bukaNik(x.nikTerenkripsi) ?? "",
    tanggalLahir: isoTgl(x.tanggalLahir), jenisKelamin: (x.jenisKelamin as "L" | "P" | null) ?? "", alamat: x.alamat ?? "", pekerjaan: x.pekerjaan ?? "",
    penyelenggaraNegara: x.penyelenggaraNegara, korbanKekerasanSeksual: x.korbanKekerasanSeksual, disabilitas: x.disabilitas,
    nomorIndukBerusaha: x.nomorIndukBerusaha ?? "", bentukBadan: x.bentukBadan ?? "", pengurusDariKunci: x.pengurusDariId ? kunci.get(x.pengurusDariId) ?? "" : "",
  }));

  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Ubah perkara {perkara.nomorLp}</h1>
      <p className="text-sm text-slate-600">Setiap perubahan dianalisis ulang. Bila hasil analisis menunjuk room lain, sistem mengusulkan pelimpahan untuk dikonfirmasi atasan.</p>
      {perkara.pasalPerluDitinjau && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{perkara.catatanTinjau}</p>}
      <FormPerkara
        perkaraId={id}
        tempusTerkunci={perkara.tempusDariKronologis}
        awal={{
          nomorLp: perkara.nomorLp, tanggalLp: isoTgl(perkara.tanggalLp), judul: perkara.judul, uraian: perkara.uraian,
          tempusMulai: iso(perkara.tempusMulai), tempusSelesai: iso(perkara.tempusSelesai), tempusPerkiraan: perkara.tempusPerkiraan,
          locusAlamat: perkara.locusAlamat, locusKota: perkara.locusKota, locusProvinsi: perkara.locusProvinsi,
          nilaiKerugian: perkara.nilaiKerugian?.toString() ?? "", buktiElektronikUtama: perkara.buktiElektronikUtama, indikasiAliranDana: perkara.indikasiAliranDana,
          pasal, pihak,
        }}
      />
    </div>
  );
}
