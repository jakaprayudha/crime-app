"use client";

import { useActionState } from "react";
import type { HasilAksi } from "@/lib/form";

type Props = {
  aksi: (s: HasilAksi, f: FormData) => Promise<HasilAksi>;
  tombol: string;
  children?: React.ReactNode;
  className?: string;
  varian?: "utama" | "sekunder" | "bahaya";
  konfirmasi?: string;
};

const KELAS_TOMBOL = {
  utama: "w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60",
  sekunder: "rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-60",
  bahaya: "rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60",
};

/** Form dengan pesan galat/sukses dari Server Action dan status loading. */
export function FormAksi({ aksi, tombol, children, className = "space-y-4", varian = "utama", konfirmasi }: Props) {
  const [hasil, jalankan, proses] = useActionState(aksi, undefined);
  return (
    <form action={jalankan} className={className} onSubmit={(e) => { if (konfirmasi && !confirm(konfirmasi)) e.preventDefault(); }}>
      {children}
      {hasil?.galat && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {hasil.galat}
        </p>
      )}
      {hasil?.ok && hasil.pesan && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{hasil.pesan}</p>}
      <button type="submit" disabled={proses} className={KELAS_TOMBOL[varian]}>
        {proses ? "Memproses…" : tombol}
      </button>
    </form>
  );
}

export function Isian(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <input
        {...rest}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
      />
    </label>
  );
}

export function Area(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <textarea
        {...rest}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
      />
    </label>
  );
}

export function Pilihan(props: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; opsi: [string, string][] }) {
  const { label, opsi, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <select {...rest} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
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
