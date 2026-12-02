"use client";

import { useActionState } from "react";
import { ArrowRight, CircleAlert, LoaderCircle, Zap } from "lucide-react";
import { masukDemo } from "./actions";

type Akun = { nrp: string; nama: string; label: string; peran: string; ket: string };

const inisial = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");

/** Daftar akun contoh; klik = langsung masuk (mode demo). */
export function AkunDemo({ akun, sandi }: { akun: Akun[]; sandi: string }) {
  const [hasil, jalankan, proses] = useActionState(masukDemo, undefined);
  return (
    <section className="mt-8 rounded-2xl bg-brand-50/60 p-4 ring-1 ring-inset ring-brand-200/70" aria-labelledby="judul-demo">
      <div className="mb-3 flex items-start gap-2">
        <Zap aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        <div>
          <h2 id="judul-demo" className="text-sm font-semibold text-slate-900">Masuk cepat (mode demo)</h2>
          <p className="text-xs text-slate-600">
            Klik salah satu peran untuk langsung masuk tanpa sandi &amp; 2FA. Atau ketik manual dengan sandi <code className="rounded bg-permukaan px-1 py-0.5 font-mono text-[0.7rem] text-slate-800 ring-1 ring-slate-200">{sandi}</code>
          </p>
        </div>
      </div>
      {hasil?.galat && (
        <p role="alert" className="mb-2 flex gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700"><CircleAlert aria-hidden className="h-4 w-4 shrink-0" /><span>{hasil.galat}</span></p>
      )}
      <form action={jalankan}>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {akun.map((a) => (
            <li key={a.nrp}>
              <button
                type="submit"
                name="nrp"
                value={a.nrp}
                disabled={proses}
                title={`Masuk sebagai ${a.nama} — ${a.peran} (${a.nrp})`}
                className="group flex h-full w-full items-center gap-2.5 rounded-xl bg-permukaan p-2.5 text-left ring-1 ring-slate-200 transition-all hover:-translate-y-px hover:ring-brand-400 hover:shadow-[var(--shadow-kartu)] disabled:opacity-60"
              >
                <span className="skema-asli grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-[0.7rem] font-semibold text-white">{inisial(a.nama)}</span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-medium text-slate-900">{a.label}</span>
                  <span className="line-clamp-2 block text-[0.7rem] text-slate-500">{a.ket}</span>
                </span>
                {proses ? <LoaderCircle aria-hidden className="h-4 w-4 shrink-0 animate-spin text-slate-400" /> : <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-brand-600" />}
              </button>
            </li>
          ))}
        </ul>
      </form>
    </section>
  );
}
