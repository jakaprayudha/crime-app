import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { SKRIP_BERSIH_SW, SKRIP_TEMA } from "@/lib/tema";

export const metadata: Metadata = {
  title: { default: "Sistem Berkas Perkara", template: "%s · Sistem Berkas Perkara" },
  description: "Manajemen berkas perkara sesuai KUHP & KUHAP baru",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#151a26" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SKRIP_TEMA }} />
        {process.env.NODE_ENV === "development" && <script dangerouslySetInnerHTML={{ __html: SKRIP_BERSIH_SW }} />}
      </head>
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
