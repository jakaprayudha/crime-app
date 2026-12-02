import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { peranDenganHak } from "@/lib/matriks-akses";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { namaTampil } from "@/lib/perkara/tampil";
import { daftarBb, hakBb, LABEL_STATUS_BB, STATUS_AKHIR, verifikasiRantai } from "@/lib/barang-bukti/layanan";
import { Area, FormAksi, Isian, Pilihan } from "@/components/FormAksi";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { registrasiAksi } from "./actions";

export default async function HalamanBarangBukti({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await bukaHalaman(`/perkara/${id}/barang-bukti`, peranDenganHak("BARANG_BUKTI", "L").filter((x) => x !== "AHLI"));
  const h = await hakBb(p, id);
  if (!h.perkara) notFound();
  const [daftar, kategori, pihak, dokumen] = await Promise.all([
    daftarBb(id),
    db.kategoriBarangBukti.findMany({ orderBy: { urutan: "asc" } }),
    db.pihak.findMany({ where: { perkaraId: id }, orderBy: { urutan: "asc" } }),
    db.dokumen.findMany({ where: { perkaraId: id, status: "AKTIF", jenisKode: { in: ["BA_SITA", "PENETAPAN_PN"] } }, orderBy: { dibuatPada: "desc" } }),
  ]);
  const pemegang = new Map((await db.pengguna.findMany({ where: { id: { in: daftar.map((x) => x.pemegangId).filter((v): v is string => !!v) } } })).map((u) => [u.id, u.nama]));
  const opsiDok = (jenis: string) => dokumen.filter((d) => d.jenisKode === jenis).map((d) => [d.id, `${d.judul}${d.nomorSurat ? ` · ${d.nomorSurat}` : ""}`] as [string, string]);
  const khusus = kategori.filter((k) => k.khusus || k.panduan);

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{h.perkara.nomorLp}</p>
          <h1 className="text-2xl font-semibold">Barang bukti</h1>
        </div>
        <Link href="/bb" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">Pindai / cari label</Link>
      </div>

      <Tabel kepala={["Label", "Barang", "Status", "Pemegang", "Rantai", ""]}>
        {daftar.map((x) => {
          const r = verifikasiRantai(x.mutasi);
          const menunggu = x.mutasi.some((m) => m.status === "MENUNGGU_PENERIMA" || m.status === "MENUNGGU_PERSETUJUAN");
          return (
            <tr key={x.id}>
              <td className="whitespace-nowrap px-4 py-2 font-mono text-xs">{x.label}</td>
              <td className="px-4 py-2">
                <Link className="underline" href={`/perkara/${id}/barang-bukti/${x.id}`}>{x.nama}</Link>
                <span className="block text-xs text-slate-500">{x.kategori.nama} · {x.jumlah}{x.pihakAsal && ` · dari ${namaTampil(x.pihakAsal, h.perkara!.tempusMulai)}`}</span>
                {x.kategori.khusus && <Lencana warna="merah">penanganan khusus</Lencana>}
              </td>
              <td className="px-4 py-2"><Lencana warna={STATUS_AKHIR.includes(x.status) ? "abu" : x.status === "DIPERIKSA" ? "biru" : "hijau"}>{LABEL_STATUS_BB[x.status]}</Lencana>{menunggu && <span className="ml-1"><Lencana warna="kuning">serah terima tertunda</Lencana></span>}</td>
              <td className="px-4 py-2 text-xs">{x.pemegangId ? pemegang.get(x.pemegangId) : x.pemegangLuar ?? "—"}<span className="block text-slate-500">{x.lokasiSimpan}</span></td>
              <td className="px-4 py-2">{r.utuh ? <Lencana warna="hijau">utuh ({x.mutasi.filter((m) => m.status === "SELESAI").length})</Lencana> : <Lencana warna="merah">bermasalah</Lencana>}{x.hashHasil === "TIDAK_COCOK" && <Lencana warna="merah">hash tidak cocok</Lencana>}</td>
              <td className="px-4 py-2 text-xs"><Link className="underline" href={`/perkara/${id}/barang-bukti/${x.id}/label`}>Label QR</Link></td>
            </tr>
          );
        })}
        {daftar.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Belum ada barang bukti.</td></tr>}
      </Tabel>

      {h.ubah && (
        <Kartu judul="Registrasi barang bukti">
          <FormAksi aksi={registrasiAksi} tombol="Daftarkan" className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="perkaraId" value={id} />
            <Isian label="Nama barang" name="nama" required />
            <Pilihan label="Kategori" name="kategoriKode" opsi={kategori.map((k) => [k.kode, `${k.nama}${k.khusus ? " ⚠" : ""}`])} />
            <Isian label="Jumlah (mis. 1 unit, 12,5 gram)" name="jumlah" required />
            <div className="sm:col-span-3"><Area label="Ciri-ciri (merek, warna, nomor seri, IMEI…)" name="ciri" rows={2} required /></div>
            <Pilihan label="Disita dari" name="pihakAsalId" opsi={[["", "—"], ...pihak.map((x) => [x.id, `${namaTampil(x, h.perkara!.tempusMulai)} (${x.peran.toLowerCase()})`] as [string, string])]} />
            <Isian label="Waktu penyitaan" name="disitaPada" type="datetime-local" required />
            <Isian label="Lokasi penyimpanan" name="lokasiSimpan" required />
            <Pilihan label="Berita acara penyitaan (wajib)" name="dokumenSitaId" opsi={[["", "— pilih —"], ...opsiDok("BA_SITA")]} />
            <Pilihan label="Izin/persetujuan pengadilan" name="dokumenIzinId" opsi={[["", "—"], ...opsiDok("PENETAPAN_PN")]} />
            <div />
            <div className="sm:col-span-3"><Area label="Penanganan khusus yang dilakukan (wajib untuk kategori ⚠)" name="penangananKhusus" rows={2} /></div>
            <Isian label="Hash akuisisi (bukti elektronik)" name="hashAkuisisi" />
            <Pilihan label="Algoritma hash" name="algoritmaHash" opsi={[["", "—"], ["SHA-256", "SHA-256"], ["SHA-1", "SHA-1"], ["MD5", "MD5"]]} />
            <Isian label="Salinan forensik (opsional)" name="salinan" type="file" />
          </FormAksi>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-slate-600 underline">Panduan penanganan khusus per kategori</summary>
            <ul className="mt-2 space-y-1">{khusus.map((k) => <li key={k.kode}><b>{k.nama}</b>{k.batasHari && ` (tindak lanjut ≤ ${k.batasHari} hari)`}: {k.panduan}</li>)}</ul>
          </details>
          <p className="mt-2 text-xs text-slate-500">Unggah berita acara penyitaan di tab Berkas terlebih dahulu. Barang tercatat dalam penguasaan Anda; cetak label QR untuk serah terima.</p>
        </Kartu>
      )}
      {daftar.some((x) => x.kategori.batasHari && x.status === "DISITA") && (
        <p className="text-xs text-slate-500">Barang dengan batas tindak lanjut: {daftar.filter((x) => x.kategori.batasHari && x.status === "DISITA").map((x) => `${x.label} (paling lambat ${fmtTanggal(new Date(x.disitaPada.getTime() + x.kategori.batasHari! * 86_400_000))})`).join(", ")}</p>
      )}
    </div>
  );
}
