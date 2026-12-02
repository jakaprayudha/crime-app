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
import { Navigasi, type ItemMenu } from "@/components/Navigasi";
import { TombolTema } from "@/components/TombolTema";
import { Bell, LogOut, MapPin } from "lucide-react";

export default async function LayoutAplikasi({ children }: { children: React.ReactNode }) {
  const p = (await sesiAktifAtauArahkan()).pengguna;

  // R-04/TH-02/TH-04: pindai tenggat RTLS & masa tahanan di latar belakang (paling sering 5 menit sekali); cron `npm run notifikasi` sebagai cadangan
  if (perluPindai()) after(async () => { await pindaiTenggat().catch((e) => console.error("pindai tenggat", e)); await pindaiTahanan().catch((e) => console.error("pindai tahanan", e)); await pindaiBarangBukti().catch((e) => console.error("pindai barang bukti", e)); await pindaiAhli().catch((e) => console.error("pindai ahli", e)); await prosesKiriman().catch((e) => console.error("kirim kanal", e)); });
  const belumDibaca = await jumlahBelumDibaca(p.id);
  const room = p.roomId ? await db.room.findUnique({ where: { id: p.roomId } }) : null;
  const lokasi = room ? teksJalur(await jalurRoom(room)) : p.peran === "WASSIDIK" ? "Lintas room" : null;

  const menu: (ItemMenu & { boleh: boolean })[] = [
    { href: "/beranda", label: "Beranda", ikon: "beranda", grup: "Utama", boleh: true },
    { href: "/dasbor", label: "Dasbor", ikon: "dasbor", grup: "Utama", boleh: PERAN_DASBOR.includes(p.peran) },
    { href: "/perkara", label: "Perkara", ikon: "perkara", grup: "Utama", boleh: PERAN_LIHAT_PERKARA.includes(p.peran) },
    { href: "/portal-ahli", label: "Portal Ahli", ikon: "portalAhli", grup: "Utama", boleh: p.peran === "AHLI" },
    { href: "/triase", label: "Triase & pelimpahan", ikon: "triase", grup: "Penyidikan", boleh: [...PERAN_TRIASE, "WASSIDIK"].includes(p.peran) },
    { href: "/ahli", label: "Direktori Ahli", ikon: "ahli", grup: "Penyidikan", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK", "MINDIK", "PENGELOLA_ATURAN"].includes(p.peran) },
    { href: "/bb", label: "Pindai barang bukti", ikon: "bb", grup: "Penyidikan", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR", "WASSIDIK", "MINDIK"].includes(p.peran) },
    { href: "/pendukung", label: "Perkara pendukung", ikon: "pendukung", grup: "Penyidikan", boleh: ["PENYIDIK", "KANIT", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/luring", label: "Mode luring", ikon: "luring", grup: "Penyidikan", boleh: ["PENYIDIK", "KANIT"].includes(p.peran) },
    { href: "/laporan/kepatuhan", label: "Kepatuhan hak", ikon: "kepatuhan", grup: "Pengawasan", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/laporan/wassidik", label: "Laporan Wassidik", ikon: "wassidik", grup: "Pengawasan", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/laporan/ahli", label: "Kinerja Ahli", ikon: "kinerja", grup: "Pengawasan", boleh: ["WASSIDIK", "KASUBDIT", "DIREKTUR"].includes(p.peran) },
    { href: "/audit", label: "Log audit", ikon: "audit", grup: "Pengawasan", boleh: PERAN_LIHAT_AUDIT.includes(p.peran) },
    { href: "/room", label: "Room", ikon: "room", grup: "Administrasi", boleh: PERAN_LIHAT_ROOM.includes(p.peran) },
    { href: "/aturan", label: "Basis data hukum", ikon: "aturan", grup: "Administrasi", boleh: PERAN_LIHAT_HUKUM.includes(p.peran) },
    { href: "/penomoran", label: "Penomoran surat", ikon: "penomoran", grup: "Administrasi", boleh: PERAN_PENOMORAN.includes(p.peran) },
    { href: "/integrasi", label: "Integrasi instansi", ikon: "integrasi", grup: "Administrasi", boleh: ["WASSIDIK", "DIREKTUR", "PENGELOLA_ATURAN"].includes(p.peran) },
    { href: "/akun", label: "Akun & keamanan", ikon: "akun", grup: "Akun", boleh: true },
  ];
  const inisial = p.nama.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");

  const kartuPengguna = (
    <Link href="/akun" className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50">
      <span className="skema-asli grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-slate-700 to-slate-900 text-xs font-semibold text-white">{inisial}</span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-medium text-slate-900">{p.nama}</span>
        <span className="block truncate text-xs text-slate-500">{LABEL_PERAN[p.peran]}</span>
      </span>
    </Link>
  );

  return (
    <div className="min-h-screen">
      <Navigasi menu={menu.filter((m) => m.boleh).map(({ boleh: _b, ...m }) => m)} kaki={kartuPengguna} />
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-permukaan/80 pl-16 pr-4 backdrop-blur-md sm:pr-6 lg:px-8">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">{LABEL_PERAN[p.peran]}</p>
            {lokasi && <p className="flex items-center gap-1 truncate text-xs text-slate-500"><MapPin aria-hidden className="h-3 w-3 shrink-0" />{lokasi}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <TombolTema />
            <Link href="/notifikasi" className="relative grid h-10 w-10 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900" aria-label={`Notifikasi, ${belumDibaca} belum dibaca`} title="Notifikasi">
              <Bell aria-hidden className="h-5 w-5" strokeWidth={1.9} />
              <span className="sr-only">Notifikasi</span>
              {belumDibaca > 0 && <span className="absolute right-1 top-1 grid min-w-[1.15rem] place-items-center rounded-full bg-red-600 px-1 text-[0.65rem] font-semibold leading-[1.15rem] text-white ring-2 ring-permukaan">{belumDibaca > 99 ? "99+" : belumDibaca}</span>}
            </Link>
            <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
            <form action={keluar}>
              <button className="flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900" title="Keluar">
                <LogOut aria-hidden className="h-4 w-4" strokeWidth={1.9} />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[90rem] flex-1 animate-muncul px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
        <DaftarSw />
      </div>
    </div>
  );
}
