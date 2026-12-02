"use client";

import { useActionState } from "react";
import { CircleCheck, CircleAlert, LoaderCircle } from "lucide-react";
import type { HasilAksi } from "@/lib/form";

type Props = {
  aksi: (s: HasilAksi, f: FormData) => Promise<HasilAksi>;
  tombol: string;
  children?: React.ReactNode;
  className?: string;
  varian?: "utama" | "utamaKecil" | "sekunder" | "bahaya";
  konfirmasi?: string;
};

const KELAS_TOMBOL = {
  utama: "tombol tombol-utama w-full px-4 py-2.5 text-sm",
  utamaKecil: "tombol tombol-utama px-3 py-1.5 text-sm",
  sekunder: "tombol tombol-sekunder px-3 py-1.5 text-sm",
  bahaya: "tombol tombol-bahaya px-3 py-1.5 text-sm",
};

/** Form dengan pesan galat/sukses dari Server Action dan status loading. */
export function FormAksi({ aksi, tombol, children, className = "space-y-4", varian = "utama", konfirmasi }: Props) {
  const [hasil, jalankan, proses] = useActionState(aksi, undefined);
  return (
    <form action={jalankan} className={className} onSubmit={(e) => { if (konfirmasi && !confirm(konfirmasi)) e.preventDefault(); }}>
      {children}
      {hasil?.galat && (
        <p role="alert" className="flex animate-muncul gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200/80">
          <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{hasil.galat}</span>
        </p>
      )}
      {hasil?.ok && hasil.pesan && (
        <p className="flex animate-muncul gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{hasil.pesan}</span>
        </p>
      )}
      <button type="submit" disabled={proses} className={KELAS_TOMBOL[varian]}>
        {proses ? <><LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />Memproses…</> : tombol}
      </button>
    </form>
  );
}

export function Isian(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <input
        {...rest}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-xs placeholder:text-slate-400"
      />
    </label>
  );
}

export function Area(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <textarea
        {...rest}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-xs placeholder:text-slate-400"
      />
    </label>
  );
}

export function Pilihan(props: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; opsi: [string, string][] }) {
  const { label, opsi, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <select {...rest} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-xs">
        {opsi.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

export function Centang(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" {...rest} className="h-4 w-4 rounded border-slate-300" />
      {label}
    </label>
  );
}
