/**
 * Kanal notifikasi selain dalam aplikasi (fase 14): email dinas & pesan singkat.
 * - Email: SMTP_URL (mis. smtp://user:pass@mail.polri.go.id:587) via nodemailer.
 * - SMS: SMS_GATEWAY_URL (POST JSON {to, message}, Authorization: Bearer SMS_GATEWAY_TOKEN).
 * Tanpa konfigurasi, pesan ditulis ke berkas antrean (storage/outbox/*.log) agar dapat diperiksa di pengembangan.
 * Isi sama dengan notifikasi dalam aplikasi — tidak memuat identitas pihak rentan.
 */
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { db } from "../db";
import { direktoriPenyimpanan, driverPenyimpanan } from "../penyimpanan";

/** Jenis yang juga dikirim lewat pesan singkat (mendesak). */
export const JENIS_SMS = new Set(["TAHANAN_DEMI_HUKUM", "TAHANAN_BATAS", "PELANGGARAN_BATAS_TAHANAN", "RTLS_TENGGAT_DEKAT", "P19_MASUK", "PRAPERADILAN", "PRAPERADILAN_PUTUSAN", "BB_INTEGRITAS"]);

export async function antreKanal(n: { id: string; jenis: string; penggunaId: string }) {
  const u = await db.pengguna.findUnique({ where: { id: n.penggunaId }, select: { email: true, telepon: true, aktif: true } });
  if (!u?.aktif) return;
  const data = [
    ...(u.email ? [{ notifikasiId: n.id, kanal: "EMAIL", tujuan: u.email }] : []),
    ...(u.telepon && JENIS_SMS.has(n.jenis) ? [{ notifikasiId: n.id, kanal: "SMS", tujuan: u.telepon }] : []),
  ];
  if (data.length) await db.kirimanNotifikasi.createMany({ data, skipDuplicates: true });
}

let transporter: nodemailer.Transporter | null = null;
async function kirimEmail(ke: string, judul: string, isi: string) {
  if (!process.env.SMTP_URL) return tulisBerkas("email", `${ke}\t${judul}\t${isi}`);
  transporter ??= nodemailer.createTransport(process.env.SMTP_URL);
  await transporter.sendMail({ from: process.env.EMAIL_PENGIRIM ?? "berkas-perkara@localhost", to: ke, subject: `[Berkas Perkara] ${judul}`, text: isi });
}
async function kirimSms(ke: string, isi: string) {
  if (!process.env.SMS_GATEWAY_URL) return tulisBerkas("sms", `${ke}\t${isi}`);
  const r = await fetch(process.env.SMS_GATEWAY_URL, { method: "POST", headers: { "Content-Type": "application/json", ...(process.env.SMS_GATEWAY_TOKEN ? { Authorization: `Bearer ${process.env.SMS_GATEWAY_TOKEN}` } : {}) }, body: JSON.stringify({ to: ke, message: isi.slice(0, 300) }) });
  if (!r.ok) throw new Error(`Gateway SMS ${r.status}`);
}
async function tulisBerkas(kanal: string, baris: string) {
  // Tanpa disk permanen (Vercel): tulis ke log fungsi agar tetap bisa diperiksa di dasbor Vercel
  if (driverPenyimpanan() !== "disk" || process.env.VERCEL) { console.info(`[outbox:${kanal}] ${baris.replace(/\n/g, " ")}`); return; }
  const dir = path.join(direktoriPenyimpanan(), "outbox");
  await mkdir(dir, { recursive: true });
  await appendFile(path.join(dir, `${kanal}.log`), `${new Date().toISOString()}\t${baris.replace(/\n/g, " ")}\n`);
}

/** Proses antrean (dipanggil pemindai berkala). Gagal → dicoba ulang sampai 5 kali. */
export async function prosesKiriman(batas = 50) {
  const daftar = await db.kirimanNotifikasi.findMany({ where: { status: "MENUNGGU", percobaan: { lt: 5 } }, orderBy: { dibuatPada: "asc" }, take: batas });
  let terkirim = 0;
  const asal = (process.env.URL_APLIKASI ?? "").replace(/\/$/, "");
  for (const k of daftar) {
    const n = await db.notifikasi.findUnique({ where: { id: k.notifikasiId } });
    if (!n) { await db.kirimanNotifikasi.update({ where: { id: k.id }, data: { status: "GAGAL", galat: "Notifikasi tidak ada" } }); continue; }
    try {
      const tautan = n.tautan ? `${asal}${n.tautan}` : "";
      if (k.kanal === "EMAIL") await kirimEmail(k.tujuan, n.judul, `${n.isi}\n\n${tautan}`);
      else await kirimSms(k.tujuan, `${n.judul}. ${n.isi}`);
      await db.kirimanNotifikasi.update({ where: { id: k.id }, data: { status: "TERKIRIM", dikirimPada: new Date(), percobaan: { increment: 1 }, galat: null } });
      terkirim++;
    } catch (e) {
      const percobaan = k.percobaan + 1;
      await db.kirimanNotifikasi.update({ where: { id: k.id }, data: { percobaan, status: percobaan >= 5 ? "GAGAL" : "MENUNGGU", galat: (e as Error).message.slice(0, 300) } });
    }
  }
  return terkirim;
}
