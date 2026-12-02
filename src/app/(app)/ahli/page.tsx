import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_DIREKTORI, statusSertifikasi } from "@/lib/ahli/layanan";
import { fmtTanggal } from "@/lib/hukum/tanggal";
import { Area, Centang, FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana, Tabel } from "@/components/Ui";
import { akunAksi, favoritAksi, simpanAhliAksi } from "./actions";

/** A-01 / RM-07: direktori Ahli lintas room, favorit per room. Dikelola Mindik / tim hukum. */
export default async function DirektoriAhli({ searchParams }: { searchParams: Promise<{ ubah?: string; bidang?: string }> }) {
  const p = await bukaHalaman("/ahli", ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK", "MINDIK", "PENGELOLA_ATURAN"]);
  const q = await searchParams;
  const kelola = (PERAN_DIREKTORI as readonly string[]).includes(p.peran);
  const [bidang, daftar, favorit] = await Promise.all([
    db.bidangAhli.findMany({ orderBy: { urutan: "asc" } }),
    db.ahli.findMany({ where: { aktif: true, ...(q.bidang ? { bidang: { has: q.bidang } } : {}) }, include: { permintaan: { select: { status: true, dibuatPada: true } }, pengguna: { select: { nrp: true } } }, orderBy: { nama: "asc" } }),
    p.roomId ? db.ahliFavorit.findMany({ where: { roomId: p.roomId } }) : [],
  ]);
  const fav = new Set(favorit.map((f) => f.ahliId));
  const urut = [...daftar].sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)));
  const namaBidang = new Map(bidang.map((b) => [b.kode, b.nama]));
  const diubah = q.ubah ? daftar.find((a) => a.id === q.ubah) : undefined;

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Direktori Ahli</h1>
        <p className="text-sm text-slate-600">Dipakai bersama lintas room. Favorit berlaku untuk room Anda.</p>
      </div>
      <form className="flex flex-wrap gap-2 text-sm">
        <select name="bidang" defaultValue={q.bidang ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
          <option value="">Semua bidang</option>
          {bidang.map((b) => <option key={b.kode} value={b.kode}>{b.nama}</option>)}
        </select>
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-white">Saring</button>
      </form>
      <Tabel kepala={["Ahli", "Bidang", "Sertifikasi", "Riwayat", "Portal", ""]}>
        {urut.map((a) => {
          const s = statusSertifikasi(a);
          return (
            <tr key={a.id}>
              <td className="px-4 py-2">{fav.has(a.id) && "★ "}{a.nama}<span className="block text-xs text-slate-500">{a.instansi}{a.kontak && ` · ${a.kontak}`}</span>{a.konflik.length > 0 && <span className="block text-xs text-amber-700">Konflik dinyatakan: {a.konflik.join(", ")}</span>}</td>
              <td className="px-4 py-2 text-xs">{a.bidang.map((b) => namaBidang.get(b) ?? b).join(", ")}</td>
              <td className="px-4 py-2 text-xs">{a.sertifikasi ?? "—"}<br /><Lencana warna={s.berlaku ? (s.teks.startsWith("berakhir") ? "kuning" : "hijau") : "merah"}>{s.teks}</Lencana></td>
              <td className="px-4 py-2 text-xs">{a.permintaan.length} permintaan{a.permintaan.length > 0 && `, terakhir ${fmtTanggal(a.permintaan.map((x) => x.dibuatPada).sort((x, y) => +y - +x)[0])}`}</td>
              <td className="px-4 py-2 text-xs">{a.pengguna ? <span className="font-mono">{a.pengguna.nrp}</span> : "belum ada akun"}</td>
              <td className="space-y-1 px-4 py-2 text-xs">
                {p.roomId && <FormAksi aksi={favoritAksi} tombol={fav.has(a.id) ? "Hapus favorit" : "★ Favorit"} varian="sekunder" className=""><input type="hidden" name="ahliId" value={a.id} /></FormAksi>}
                {kelola && <a className="block underline" href={`/ahli?ubah=${a.id}`}>Ubah</a>}
                {kelola && !a.pengguna && <FormAksi aksi={akunAksi} tombol="Buat akun portal" varian="sekunder" className="" konfirmasi="Buat akun portal untuk Ahli ini?"><input type="hidden" name="ahliId" value={a.id} /></FormAksi>}
              </td>
            </tr>
          );
        })}
      </Tabel>
      {kelola && (
        <Kartu judul={diubah ? `Ubah: ${diubah.nama}` : "Tambah Ahli"}>
          <FormAksi key={diubah?.id ?? "baru"} aksi={simpanAhliAksi} tombol="Simpan" className="grid gap-3 sm:grid-cols-3">
            {diubah && <input type="hidden" name="ahliId" value={diubah.id} />}
            <Isian label="Nama" name="nama" required defaultValue={diubah?.nama} />
            <Isian label="Instansi" name="instansi" required defaultValue={diubah?.instansi} />
            <Isian label="Kontak (dinas)" name="kontak" defaultValue={diubah?.kontak ?? ""} />
            <Isian label="Sertifikasi / kredensial" name="sertifikasi" defaultValue={diubah?.sertifikasi ?? ""} />
            <Isian label="Berlaku sampai" name="berlakuSampai" type="date" defaultValue={diubah?.berlakuSampai?.toISOString().slice(0, 10) ?? ""} />
            <Isian label="NIK (untuk cek konflik; disimpan sebagai hash)" name="nik" inputMode="numeric" maxLength={16} />
            <fieldset className="sm:col-span-3"><legend className="mb-1 text-sm font-medium text-slate-700">Bidang</legend><div className="flex flex-wrap gap-4">{bidang.map((b) => <Centang key={b.kode} name="bidang" value={b.kode} label={b.nama} defaultChecked={diubah?.bidang.includes(b.kode)} />)}</div></fieldset>
            <div className="sm:col-span-3"><Area label="Pihak/instansi yang berpotensi konflik kepentingan (satu per baris)" name="konflik" rows={2} defaultValue={diubah?.konflik.join("\n")} /></div>
          </FormAksi>
        </Kartu>
      )}
    </div>
  );
}
