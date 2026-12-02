import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { bolehUbahPerkara, wherePerkara } from "@/lib/akses";
import { namaTampil } from "@/lib/perkara/tampil";
import { daftarPesan, INSTANSI, KIRIMAN, modeInstansi, type Instansi } from "@/lib/integrasi/layanan";
import { FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan, Tabel } from "@/components/Ui";
import { abaikanAksi, kirimAksi, nikAksi, simulasiAksi, terapkanAksi, tteAksi } from "./actions";

const waktu = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

export default async function HalamanIntegrasi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/integrasi`, ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK"]);
  const perkara = await db.perkara.findFirst({ where: { AND: [{ id }, await wherePerkara(p)] } });
  if (!perkara) notFound();
  const [ubah, pesan, pihak, dokumen, bb, pengiriman, pengajuan, tahanan] = await Promise.all([
    bolehUbahPerkara(p, perkara), daftarPesan(p, id),
    db.pihak.findMany({ where: { perkaraId: id, jenis: "ORANG" }, orderBy: { urutan: "asc" } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF" }, include: { jenis: true }, orderBy: { dibuatPada: "desc" } }),
    db.barangBukti.findMany({ where: { perkaraId: id } }),
    db.pengirimanBerkas.findMany({ where: { perkaraId: id }, orderBy: { ke: "desc" } }),
    db.pengajuanPerpanjangan.findMany({ where: { tahanan: { perkaraId: id }, ditujukan: "PENGADILAN" } }),
    db.tahanan.findMany({ where: { perkaraId: id }, include: { pihak: true } }),
  ]);
  const nama = (x: (typeof pihak)[number]) => namaTampil(x, perkara.tempusMulai);
  const objek: [string, string][] = [["", "— objek —"],
    ...dokumen.map((d) => [d.id, `Dokumen: ${d.judul} (${d.jenis.nama})`] as [string, string]),
    ...pengiriman.map((k) => [k.id, `Pengiriman Tahap I ke-${k.ke}`] as [string, string]),
    ...bb.map((x) => [x.id, `Barang bukti ${x.label}: ${x.nama}`] as [string, string]),
    ...pihak.map((x) => [x.id, `Pihak: ${nama(x)} (${x.peran.toLowerCase()})`] as [string, string]),
    ...pengajuan.map((a) => [a.id, `Pengajuan perpanjangan ${a.nomorSurat}`] as [string, string]),
    ...tahanan.map((t) => [t.id, `Tahanan T-${t.nomor}`] as [string, string])];
  const simulasi = (Object.keys(INSTANSI) as Instansi[]).some((i) => modeInstansi(i) === "SIMULASI");
  const masuk = pesan.filter((x) => x.arah === "MASUK" && x.status === "DITERIMA");
  const ids = (k: string, v: string) => <input type="hidden" name={k} value={v} />;

  return (
    <div className="max-w-6xl space-y-5">
      <div><p className="font-mono text-xs text-slate-500">{perkara.nomorLp}</p><h1 className="text-2xl font-semibold">Integrasi instansi</h1></div>
      {simulasi && <Peringatan>Sebagian integrasi berjalan dalam mode <b>SIMULASI</b> — balasan tiruan, bukan sistem instansi sebenarnya. Spesifikasi API & MoU tiap instansi diperlukan untuk mode produksi.</Peringatan>}

      {masuk.length > 0 && (
        <Kartu judul={`Data masuk menunggu diterapkan (${masuk.length})`}>
          <ul className="space-y-2 text-sm">
            {masuk.map((m) => (
              <li key={m.id} className="rounded-md p-2 ring-1 ring-amber-200">
                <p><b>{INSTANSI[m.instansi as Instansi]}</b> · {m.jenis.replace(/_/g, " ").toLowerCase()} · {waktu(m.dibuatPada)} {m.mode === "SIMULASI" && <Lencana warna="kuning">simulasi</Lencana>}</p>
                <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-xs text-slate-600">{JSON.stringify(m.ringkasan, null, 1)}</pre>
                {ubah && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <FormAksi aksi={terapkanAksi} tombol="Terapkan ke perkara" varian="sekunder" className="">{ids("perkaraId", id)}{ids("pesanId", m.id)}</FormAksi>
                    <FormAksi aksi={abaikanAksi} tombol="Abaikan" varian="bahaya" className="flex items-end gap-2">{ids("perkaraId", id)}{ids("pesanId", m.id)}<Isian label="Alasan" name="alasan" /></FormAksi>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Kartu>
      )}

      {ubah && (
        <div className="grid gap-4 md:grid-cols-2">
          <Kartu judul="Dukcapil — verifikasi NIK">
            <ul className="mb-2 text-sm">{pihak.filter((x) => x.nikTerenkripsi).map((x) => <li key={x.id}>{nama(x)}: {x.nikVerifikasiHasil ? <Lencana warna={x.nikVerifikasiHasil === "COCOK" ? "hijau" : "merah"}>{x.nikVerifikasiHasil.replace("_", " ").toLowerCase()}</Lencana> : "belum diverifikasi"}</li>)}</ul>
            <FormAksi aksi={nikAksi} tombol="Verifikasi" varian="sekunder" className="flex items-end gap-2">{ids("perkaraId", id)}<Pilihan label="Pihak ber-NIK" name="pihakId" opsi={pihak.filter((x) => x.nikTerenkripsi).map((x) => [x.id, nama(x)])} /></FormAksi>
          </Kartu>
          <Kartu judul="BSrE — tanda tangan elektronik">
            <FormAksi aksi={tteAksi} tombol="Tanda tangani" varian="sekunder" className="flex items-end gap-2">{ids("perkaraId", id)}<Pilihan label="Dokumen (versi terbaru)" name="dokumenId" opsi={dokumen.map((d) => [d.id, `${d.judul}${d.tteReferensi ? " ✓TTE" : ""}`])} /></FormAksi>
          </Kartu>
          <Kartu judul="Kirim ke instansi">
            <FormAksi aksi={kirimAksi} tombol="Kirim" varian="sekunder" className="space-y-2">
              {ids("perkaraId", id)}
              <Pilihan label="Kiriman" name="kiriman" opsi={KIRIMAN.filter((k) => modeInstansi(k.instansi) !== "NONAKTIF").map((k) => [`${k.instansi}:${k.jenis}`, `${INSTANSI[k.instansi]}: ${k.label}`])} />
              <Pilihan label="Objek" name="objekId" opsi={objek} />
            </FormAksi>
          </Kartu>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Log pertukaran data</h2>
        <Tabel kepala={["Waktu", "Instansi", "Arah", "Jenis", "Status", "Referensi", ""]}>
          {pesan.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2 text-xs">{waktu(m.dibuatPada)}</td>
              <td className="px-4 py-2 text-xs">{INSTANSI[m.instansi as Instansi]} {m.mode === "SIMULASI" && <Lencana warna="kuning">simulasi</Lencana>}</td>
              <td className="px-4 py-2 text-xs">{m.arah.toLowerCase()}</td>
              <td className="px-4 py-2 text-xs">{m.jenis.replace(/_/g, " ").toLowerCase()}</td>
              <td className="px-4 py-2 text-xs"><Lencana warna={m.status === "GAGAL" ? "merah" : m.status === "DITERIMA" ? "kuning" : "hijau"}>{m.status.toLowerCase()}</Lencana>{m.galat && <span className="block text-red-700">{m.galat}</span>}</td>
              <td className="px-4 py-2 font-mono text-xs">{m.referensiLuar ?? "—"}</td>
              <td className="px-4 py-2 text-xs">{ubah && m.arah === "KELUAR" && m.mode === "SIMULASI" && m.status === "TERKIRIM" && ["LABFOR", "PPATK", "KEJAKSAAN", "PENGADILAN", "BAPAS"].includes(m.instansi) && <FormAksi aksi={simulasiAksi} tombol="Simulasikan balasan" varian="sekunder" className="">{ids("perkaraId", id)}{ids("pesanId", m.id)}</FormAksi>}</td>
            </tr>
          ))}
          {!pesan.length && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-500">Belum ada pertukaran data.</td></tr>}
        </Tabel>
      </section>
    </div>
  );
}
