import Link from "next/link";
import { sesiAktifAtauArahkan } from "@/lib/sesi";
import { LABEL_PERAN, PERAN_DASBOR, PERAN_LIHAT_AUDIT, PERAN_LIHAT_HUKUM, PERAN_LIHAT_PERKARA, PERAN_LIHAT_ROOM, PERAN_PENOMORAN, PERAN_TRIASE } from "@/lib/peran";
import { jalurRoom, teksJalur } from "@/lib/akses";
import { db } from "@/lib/db";
import { keluar } from "@/app/login/actions";
import { after } from "next/server";
import { jumlahBelumDibaca } from "@/lib/notifikasi";
import { perluPindai, pindaiTenggat } from "@/lib/rtls/layanan";
import { pindaiTahanan } from "@/lib/tahanan/layanan";
import { pindaiBarangBukti } from "@/lib/barang-bukti/layanan";
import { pindaiAhli } from "@/lib/ahli/layanan";
import { prosesKiriman } from "@/lib/kanal/kirim";
import { DaftarSw } from "@/components/DaftarSw";

export default async function LayoutAplikasi({ children }: { children: React.ReactNode }) {
  const p = (await sesiAktifAtauArahkan()).pengguna;

  // R-04/TH-02/TH-04: pindai tenggat RTLS & masa tahanan di latar belakang (paling sering 5 menit sekali); cron `npm run notifikasi` sebagai cadangan
  if (perluPindai()) after(async () => { await pindaiTenggat().catch((e) => console.error("pindai tenggat", e)); await pindaiTahanan().catch((e) => console.error("pindai tahanan", e)); await pindaiBarangBukti().catch((e) => console.error("pindai barang bukti", e)); await pindaiAhli().catch((e) => console.error("pindai ahli", e)); await prosesKiriman().catch((e) => console.error("kirim kanal", e)); });
  const belumDibaca = await jumlahBelumDibaca(p.id);
  const room = p.roomId ? await db.room.findUnique({ where: { id: p.roomId } }) : null;
  const lokasi = room ? teksJalur(await jalurRoom(room)) : p.peran === "WASSIDIK" ? "Lintas room" : null;

  const menu = [
    { href: "/beranda", label: "Beranda", boleh: true },
    { href: "/dasbor", label: "Dasbor", boleh: PERAN_DASBOR.includes(p.peran) },
    { href: "/perkara", label: "Perkara", boleh: PERAN_LIHAT_PERKARA.includes(p.peran) },
    { href: "/portal-ahli", label: "Portal Ahli", boleh: p.peran === "AHLI" },
    { href: "/ahli", label: "Direktori Ahli", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK", "MINDIK", "PENGELOLA_ATURAN"].includes(p.peran) },
    { href: "/bb", label: "Pindai barang bukti", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK", "MINDIK"].includes(p.peran) },
    { href: "/triase", label: "Triase & pelimpahan", boleh: [...PERAN_TRIASE, "WASSIDIK"].includes(p.peran) },
    { href: "/room", label: "Room", boleh: PERAN_LIHAT_ROOM.includes(p.peran) },
    { href: "/aturan", label: "Basis data hukum", boleh: PERAN_LIHAT_HUKUM.includes(p.peran) },
    { href: "/penomoran", label: "Penomoran surat", boleh: PERAN_PENOMORAN.includes(p.peran) },
    { href: "/laporan/kepatuhan", label: "Kepatuhan hak", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/pendukung", label: "Perkara pendukung", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/luring", label: "Mode luring", boleh: ["PENYIDIK", "KANIT"].includes(p.peran) },
    { href: "/laporan/wassidik", label: "Laporan Wassidik", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/laporan/ahli", label: "Kinerja Ahli", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/integrasi", label: "Integrasi instansi", boleh: ["WASSIDIK", "DIREKTUR", "PENGELOLA_ATURAN"].includes(p.peran) },
    { href: "/audit", label: "Log audit", boleh: PERAN_LIHAT_AUDIT.includes(p.peran) },
    { href: "/akun", label: "Akun & keamanan", boleh: true },
  ].filter((m) => m.boleh);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-60 md:border-b-0 md:border-r">
        <div className="px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Sistem Berkas Perkara</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col">
          {menu.map((m) => (
            <Link key={m.href} href={m.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              {m.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{p.nama}</p>
            <p className="truncate text-xs text-slate-500">
              {LABEL_PERAN[p.peran]}
              {lokasi ? ` · ${lokasi}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3">
          <Link href="/notifikasi" className="relative rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100" aria-label={`Notifikasi, ${belumDibaca} belum dibaca`}>
            Notifikasi
            {belumDibaca > 0 && <span className="ml-1.5 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">{belumDibaca}</span>}
          </Link>
          <form action={keluar}>
            <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">Keluar</button>
          </form>
          </div>
        </header>
        <main className="flex-1 p-6">{children}</main>
        <DaftarSw />
      </div>
    </div>
  );
}
