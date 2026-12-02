import { TombolTema } from "@/components/TombolTema";
import { FileLock2, Landmark, ShieldCheck, Timer } from "lucide-react";

const FITUR = [
  { Ikon: FileLock2, judul: "Berkas terenkripsi & terverifikasi", ket: "Setiap dokumen disimpan terenkripsi dan diperiksa integritasnya saat dibuka." },
  { Ikon: Timer, judul: "Tenggat KUHAP terpantau", ket: "RTLS, masa penahanan, dan barang bukti diingatkan otomatis." },
  { Ikon: ShieldCheck, judul: "Akses berbasis peran & audit", ket: "Setiap akses dibatasi per room dan tercatat di log audit." },
];

export default function LayoutLogin({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Panel merek */}
      <section className="skema-asli relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-brand-600/40 blur-3xl" />
          <div className="absolute -bottom-40 right-0 h-[30rem] w-[30rem] rounded-full bg-indigo-500/25 blur-3xl" />
          <div className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]" />
        </div>
        <div className="relative flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <Landmark aria-hidden className="h-5 w-5" />
          </span>
          <span className="text-sm font-semibold tracking-tight">Sistem Berkas Perkara</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Penyidikan yang tertib, terukur, dan akuntabel.</h2>
          <p className="mt-4 text-brand-200">Kelola berkas perkara dari laporan hingga P-21 sesuai KUHP &amp; KUHAP baru, dalam satu tempat.</p>
          <ul className="mt-10 space-y-5">
            {FITUR.map(({ Ikon, judul, ket }) => (
              <li key={judul} className="flex gap-4">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15"><Ikon aria-hidden className="h-4 w-4" /></span>
                <span>
                  <span className="block text-sm font-medium">{judul}</span>
                  <span className="block text-sm text-brand-200/80">{ket}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-300/70">Penggunaan sistem ini dipantau dan tercatat. Akses tanpa hak dapat dipidana.</p>
      </section>

      {/* Formulir */}
      <section className="relative flex items-center justify-center overflow-y-auto bg-permukaan px-6 py-12">
        <TombolTema className="absolute right-4 top-4" />
        <div className="w-full max-w-md animate-muncul">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="skema-asli grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-800 text-white"><Landmark aria-hidden className="h-4 w-4" /></span>
            <span className="text-sm font-semibold tracking-tight">Sistem Berkas Perkara</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
