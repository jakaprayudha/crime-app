import { bukaHalaman } from "@/lib/sesi";
import { LABEL_PERAN } from "@/lib/peran";
import { db } from "@/lib/db";
import { jalurRoom, teksJalur } from "@/lib/akses";
import { FormSandi } from "./FormSandi";

export default async function HalamanAkun() {
  const p = await bukaHalaman("/akun");
  const room = p.roomId ? await db.room.findUnique({ where: { id: p.roomId } }) : null;
  const baris: [string, string][] = [
    ["Nama", p.nama],
    ["NRP / ID", p.nrp],
    ["Pangkat", p.pangkat ?? "—"],
    ["Jabatan", p.jabatan ?? "—"],
    ["Room", room ? teksJalur(await jalurRoom(room)) : p.peran === "WASSIDIK" ? "Lintas room (hanya baca)" : "—"],
    ["Peran", LABEL_PERAN[p.peran]],
    ["Verifikasi dua langkah", p.totpAktif ? "Aktif" : "Belum aktif"],
  ];
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">Akun & keamanan</h1>
      <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
        <dl className="grid grid-cols-[10rem_1fr] gap-y-2 text-sm">
          {baris.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-slate-500">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-slate-500">Profil, room, dan peran diambil otomatis dari data personel; perubahan dilakukan di data personel, bukan di aplikasi ini.</p>
      </section>
      <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="mb-4 font-medium">Ganti kata sandi</h2>
        <FormSandi />
      </section>
    </div>
  );
}
