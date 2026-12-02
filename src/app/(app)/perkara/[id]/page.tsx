import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_LIHAT_PERKARA } from "@/lib/peran";
import { ambilPerkaraTerlihat, bolehUbahPerkara, jalurRoom, konfigurasiUntukRoom, tampilanTerbatas, teksJalur } from "@/lib/akses";
import { MATRIKS, type Fitur } from "@/lib/matriks-akses";
import { kategoriDendaBerlaku } from "@/lib/hukum/versi";
import { rupiah, teksAncaman } from "@/lib/hukum/ancaman";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { LABEL_PERAN_PIHAK, namaTampil, rentan } from "@/lib/perkara/tampil";
import { samarkanNik, bukaNik } from "@/lib/nik";
import { Kartu, Lencana, Peringatan, Tabel } from "@/components/Ui";
import { LABEL_STATUS_PERKARA } from "@/lib/berkas/kelengkapan";
import { evaluasiRj } from "@/lib/penutupan/layanan";

const LABEL_HAK = { U: "ubah", S: "setujui", L: "lihat" } as const;
const LABEL_STATUS = {
  OTOMATIS: ["hijau", "otomatis"], TRIASE: ["kuning", "triase"], DIKONFIRMASI: ["hijau", "triase dikonfirmasi"],
  USULAN_PELIMPAHAN: ["biru", "usulan pelimpahan"], PELIMPAHAN_DISETUJUI: ["hijau", "pelimpahan disetujui"],
  PELIMPAHAN_DITOLAK: ["merah", "pelimpahan ditolak"], DIGANTIKAN: ["abu", "digantikan"],
} as const;
const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export default async function DetailPerkara({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}`, PERAN_LIHAT_PERKARA);
  const dasar = await ambilPerkaraTerlihat(p, id);
  if (!dasar) notFound(); // tidak membocorkan apakah perkara ada

  const jalur = dasar.unit ? teksJalur(await jalurRoom(dasar.unit)) : `${dasar.kesatuan.nama} › antrean triase`;
  if (tampilanTerbatas(p)) {
    return (
      <div className="max-w-2xl space-y-2">
        <p className="text-xs uppercase text-slate-500">Sampul berkas</p>
        <h1 className="text-2xl font-semibold">{dasar.judul}</h1>
        <p className="font-mono text-sm">{dasar.nomorLp}</p>
        <p className="text-sm text-slate-600">{jalur}</p>
      </div>
    );
  }

  const perkara = await db.perkara.findUniqueOrThrow({
    where: { id },
    include: {
      pihak: { orderBy: { urutan: "asc" }, include: { pengurusDari: true } },
      pasal: { orderBy: { urutan: "asc" }, include: { pasalVersi: { include: { pasal: { include: { uu: true } }, unsur: { orderBy: { urutan: "asc" } } } }, pembandingVersi: { include: { pasal: { include: { uu: true } } } } } },
      penempatan: { orderBy: { dibuatPada: "desc" }, include: { setAturan: true, diputuskanOleh: true } },
      dibuatOleh: true,
    },
  });
  const [denda, konfig, rooms, ubah] = await Promise.all([
    kategoriDendaBerlaku(),
    dasar.unit ? konfigurasiUntukRoom(dasar.unit) : null,
    db.room.findMany({ where: { id: { in: [...perkara.pendukungRoomIds, ...perkara.penempatan.flatMap((x) => [x.unitId ?? "", x.roomUtamaId ?? "", ...x.kandidatRoomIds])] } } }),
    bolehUbahPerkara(p, perkara),
  ]);
  const namaRoom = (rid: string | null) => rooms.find((r) => r.id === rid)?.nama ?? "—";
  const terakhir = perkara.penempatan.find((x) => x.status !== "DIGANTIKAN");
  const usulan = perkara.penempatan.find((x) => x.status === "USULAN_PELIMPAHAN");
  const hak = (Object.keys(MATRIKS) as Fitur[]).map((f) => [f, MATRIKS[f][p.peran] ?? []] as const).filter(([, h]) => h.length);

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p>
          <h1 className="text-2xl font-semibold">{perkara.judul}</h1>
          <p className="text-sm text-slate-600">{jalur}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {perkara.statusPenempatan === "TRIASE" ? <Lencana warna="kuning">antrean triase</Lencana> : <Lencana warna="hijau">ditempatkan</Lencana>}
            <Lencana warna={perkara.status === "P21" ? "hijau" : perkara.status === "P19" ? "kuning" : perkara.status === "BERKAS_DIKIRIM" ? "biru" : "abu"}>{LABEL_STATUS_PERKARA[perkara.status] ?? perkara.status}</Lencana>
            {perkara.targetP21 && <Lencana>target P-21 {fmtTanggal(perkara.targetP21)}</Lencana>}
            {(await evaluasiRj(perkara.id)).memenuhi && <Lencana warna="biru">memenuhi syarat RJ (saran)</Lencana>}
            <Lencana warna={perkara.rezimKuhp === "PERALIHAN" ? "kuning" : "abu"}>{perkara.rezimKuhp === "PERALIHAN" ? "rezim peralihan" : "KUHP baru"}</Lencana>
            {usulan && <Lencana warna="biru">usulan pelimpahan</Lencana>}
          </div>
        </div>
        {ubah && <Link href={`/perkara/${id}/ubah`} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white">Ubah data</Link>}
      </div>

      {perkara.pasalPerluDitinjau && (
        <Peringatan warna="merah">
          {perkara.catatanTinjau} {ubah && <Link className="font-medium underline" href={`/perkara/${id}/ubah`}>Tinjau pasal</Link>}
        </Peringatan>
      )}

      <Kartu judul="Penempatan room">
        {terakhir && (
          <div className="space-y-2 text-sm">
            <p>
              {perkara.statusPenempatan === "TRIASE"
                ? <>Menunggu konfirmasi atasan. Usulan sistem: <b>{terakhir.kandidatRoomIds.map(namaRoom).join(", ") || "—"}</b></>
                : <>Room: <b>{jalur}</b></>}
              {" · "}keyakinan {Math.round(terakhir.keyakinan * 100)}% · aturan versi {terakhir.setAturan.versi}
            </p>
            <p className="text-slate-600">Alasan: {terakhir.alasan}</p>
            {perkara.pendukungRoomIds.length > 0 && <p>Room pendukung (RM-04): {perkara.pendukungRoomIds.map(namaRoom).join(", ")}</p>}
            {usulan && <Peringatan warna="biru">Sistem mengusulkan pelimpahan ke <b>{namaRoom(usulan.roomUtamaId)}</b>. Menunggu keputusan atasan room saat ini.</Peringatan>}
          </div>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600">Riwayat penempatan ({perkara.penempatan.length})</summary>
          <div className="mt-2">
            <Tabel kepala={["Waktu", "Status", "Room / unit", "Keyakinan", "Pemicu", "Keputusan"]}>
              {perkara.penempatan.map((x) => {
                const [w, l] = LABEL_STATUS[x.status];
                return (
                  <tr key={x.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">{waktu(x.dibuatPada)}</td>
                    <td className="px-4 py-2"><Lencana warna={w}>{l}</Lencana></td>
                    <td className="px-4 py-2 text-xs">{x.unitId ? namaRoom(x.unitId) + " · " : ""}{x.status === "TRIASE" ? x.kandidatRoomIds.map(namaRoom).join(" / ") : namaRoom(x.roomUtamaId)}</td>
                    <td className="px-4 py-2 text-xs">{Math.round(x.keyakinan * 100)}%</td>
                    <td className="px-4 py-2 text-xs">{x.pemicu}</td>
                    <td className="px-4 py-2 text-xs">{x.diputuskanOleh ? `${x.diputuskanOleh.nama}${x.catatanKeputusan ? `: ${x.catatanKeputusan}` : ""}` : ""}</td>
                  </tr>
                );
              })}
            </Tabel>
          </div>
        </details>
      </Kartu>

      <Kartu judul="Data perkara">
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
          <dt className="text-slate-500">Tanggal LP</dt><dd>{fmtTanggal(perkara.tanggalLp)}</dd>
          <dt className="text-slate-500">Tempus delicti</dt>
          <dd>
            {waktu(perkara.tempusMulai)}{perkara.tempusSelesai && ` s.d. ${waktu(perkara.tempusSelesai)}`}{perkara.tempusPerkiraan && " (perkiraan)"}
            {perkara.tempusDariKronologis && <span className="ml-1"><Lencana warna="biru">dari kronologis</Lencana></span>}
          </dd>
          <dt className="text-slate-500">Locus delicti</dt><dd>{perkara.locusAlamat}, {perkara.locusKota}, {perkara.locusProvinsi}</dd>
          <dt className="text-slate-500">Kerugian</dt><dd>{perkara.nilaiKerugian ? rupiah(perkara.nilaiKerugian) : "—"}</dd>
          <dt className="text-slate-500">Penanda</dt>
          <dd>{[perkara.buktiElektronikUtama && "bukti elektronik sarana utama", perkara.indikasiAliranDana && "indikasi aliran dana"].filter(Boolean).join(", ") || "—"}</dd>
          <dt className="text-slate-500">Uraian</dt><dd className="whitespace-pre-line">{perkara.uraian}</dd>
          <dt className="text-slate-500">Dibuat oleh</dt><dd>{perkara.dibuatOleh?.nama ?? "—"} · {waktu(perkara.dibuatPada)}</dd>
        </dl>
      </Kartu>

      <Kartu judul="Pasal yang disangkakan">
        <div className="space-y-4">
          {perkara.pasal.map((x) => {
            const v = x.pasalVersi;
            return (
              <div key={x.id} className="text-sm">
                <p className="font-medium">
                  Pasal {v.pasal.nomor} {v.pasal.uu.singkatan} — {v.judul} {x.juncto && <span className="font-normal text-slate-600">{x.juncto}</span>}
                </p>
                <p className="text-xs text-slate-600">{teksAncaman(v, v.pasal.uuKode === "KUHP_BARU" ? denda?.nominal : null)} · versi {v.versi}</p>
                <ol className="mt-1 list-decimal pl-5 text-xs text-slate-600">{v.unsur.map((u) => <li key={u.id}>{u.teks}</li>)}</ol>
                {perkara.rezimKuhp === "PERALIHAN" && x.diterapkan && (
                  <div className="mt-2">
                    <Peringatan>
                      Peralihan: diterapkan <b>KUHP {x.diterapkan === "LAMA" ? "lama" : "baru"}</b>
                      {x.pembandingVersi && <> (pembanding: Pasal {x.pembandingVersi.pasal.nomor} {x.pembandingVersi.pasal.uu.singkatan} — {teksAncaman(x.pembandingVersi, null)})</>}.
                      <br />Alasan: {x.alasanPeralihan}
                    </Peringatan>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Kartu>

      <Kartu judul="Pihak">
        <Tabel kepala={["Peran", "Nama", "Subjek", "NIK", "Keterangan"]}>
          {perkara.pihak.map((x) => (
            <tr key={x.id}>
              <td className="px-4 py-2">{LABEL_PERAN_PIHAK[x.peran]}</td>
              <td className="px-4 py-2">{namaTampil(x, perkara.tempusMulai)}</td>
              <td className="px-4 py-2 text-xs">{x.jenis === "KORPORASI" ? `Korporasi${x.bentukBadan ? ` (${x.bentukBadan})` : ""}` : "Orang"}</td>
              <td className="px-4 py-2 font-mono text-xs">{rentan(x, perkara.tempusMulai) ? "disamarkan" : samarkanNik(bukaNik(x.nikTerenkripsi))}</td>
              <td className="space-x-1 px-4 py-2">
                {rentan(x, perkara.tempusMulai) && <Lencana warna="merah">rentan</Lencana>}
                {x.penyelenggaraNegara && <Lencana>penyelenggara negara</Lencana>}
                {x.disabilitas && <Lencana>disabilitas</Lencana>}
                {x.pengurusDari && <Lencana>pengurus {x.pengurusDari.nama}</Lencana>}
              </td>
            </tr>
          ))}
        </Tabel>
      </Kartu>

      {konfig && (
        <Kartu judul="Konfigurasi room yang berlaku">
          <p className="text-sm">Dasar hukum khusus: {konfig.konfig.dasarHukumKhusus.join("; ") || "KUHP baru"} · Ahli default: {konfig.konfig.ahliDefault.join(", ")} · Tenggat standar RTLS: {konfig.konfig.tenggatRtlsHari} hari</p>
        </Kartu>
      )}
      <Kartu judul="Hak Anda pada perkara ini">
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {hak.map(([f, h]) => <li key={f}><span className="text-slate-500">{f.replaceAll("_", " ").toLowerCase()}:</span> {h.map((x) => LABEL_HAK[x]).join(", ")}</li>)}
        </ul>
      </Kartu>
    </div>
  );
}
