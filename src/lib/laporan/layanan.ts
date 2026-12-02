/** Laporan kepatuhan Wassidik & kinerja Ahli (fase 14). Cakupan mengikuti room peminta (Wassidik: semua). */
import type { Pengguna, Peran } from "@prisma/client";
import { db } from "../db";
import { catatAudit } from "../audit";
import { jalurRoom, teksJalur, wherePerkara } from "../akses";
import { hariWib } from "../rtls/layanan";
import { kepatuhanSesi } from "../hak/layanan";

export const PERAN_LAPORAN: Peran[] = ["WASSIDIK", "KASUBDIT", "DIREKTUR"];

async function namaRoom(unit: { id: string; kode: string } | null, cache: Map<string, string>) {
  if (!unit) return "Tanpa unit";
  if (!cache.has(unit.id)) cache.set(unit.id, teksJalur((await jalurRoom(unit)).slice(1)));
  return cache.get(unit.id)!;
}

/** Pelanggaran tenggat RTLS, pelanggaran batas tahanan, pemeriksaan tanpa rekaman, berkas dengan P-19 berulang. */
export async function laporanWassidik(p: Pengguna, dari: Date, sampai: Date, kini = new Date()) {
  if (!PERAN_LAPORAN.includes(p.peran)) throw new Error("Laporan untuk Wassidik/Kasubdit/Direktur");
  const where = await wherePerkara(p);
  const [rtls, tahanan, sesi, p19] = await Promise.all([
    db.tindakanRtls.findMany({ where: { perkara: where, persetujuan: "DISETUJUI", tenggat: { gte: dari, lt: sampai } }, include: { perkara: { include: { unit: true } } } }),
    db.tahanan.findMany({ where: { perkara: where, OR: [{ terlambatJam: { gt: 0 } }, { status: "HARUS_DIBEBASKAN" }], tahap: { some: { berakhir: { gte: dari, lt: sampai } } } }, include: { perkara: { include: { unit: true } } } }),
    db.sesiPemeriksaan.findMany({ where: { perkara: where, status: "SELESAI", selesaiPada: { gte: dari, lt: sampai } }, include: { pihak: true, perkara: { include: { unit: true } } } }),
    db.p19.groupBy({ by: ["perkaraId"], where: { perkara: where }, _count: true }),
  ]);
  const cache = new Map<string, string>();
  const rincian: { jenis: string; room: string; perkaraId: string; nomorLp: string; uraian: string }[] = [];
  for (const t of rtls) {
    const telat = t.status === "SELESAI" ? !!t.selesaiPada && hariWib(t.selesaiPada) > hariWib(t.tenggat) : hariWib(kini) > hariWib(t.tenggat);
    if (telat) rincian.push({ jenis: "TENGGAT_RTLS", room: await namaRoom(t.perkara.unit, cache), perkaraId: t.perkaraId, nomorLp: t.perkara.nomorLp, uraian: `RTLS #${t.nomor} ${t.status === "SELESAI" ? "selesai terlambat" : "lewat tenggat"}` });
  }
  for (const t of tahanan) rincian.push({ jenis: "BATAS_TAHANAN", room: await namaRoom(t.perkara.unit, cache), perkaraId: t.perkaraId, nomorLp: t.perkara.nomorLp, uraian: t.status === "HARUS_DIBEBASKAN" ? `T-${t.nomor} belum dibebaskan setelah masa habis` : `T-${t.nomor} dibebaskan terlambat ${t.terlambatJam} jam` });
  for (const s of sesi) if (kepatuhanSesi(s, s.pihak).some((x) => x.kode === "REKAMAN")) rincian.push({ jenis: "TANPA_REKAMAN", room: await namaRoom(s.perkara.unit, cache), perkaraId: s.perkaraId, nomorLp: s.perkara.nomorLp, uraian: `Pemeriksaan #${s.nomor} tanpa rekaman` });
  const berulang = p19.filter((x) => x._count >= 2);
  const perkaraBerulang = await db.perkara.findMany({ where: { id: { in: berulang.map((x) => x.perkaraId) } }, include: { unit: true } });
  for (const x of perkaraBerulang) rincian.push({ jenis: "P19_BERULANG", room: await namaRoom(x.unit, cache), perkaraId: x.id, nomorLp: x.nomorLp, uraian: `${berulang.find((b) => b.perkaraId === x.id)!._count} kali P-19` });
  const ringkasan = [...new Set(rincian.map((r) => r.room))].sort().map((room) => {
    const r = rincian.filter((x) => x.room === room);
    return { room, tenggatRtls: r.filter((x) => x.jenis === "TENGGAT_RTLS").length, batasTahanan: r.filter((x) => x.jenis === "BATAS_TAHANAN").length, tanpaRekaman: r.filter((x) => x.jenis === "TANPA_REKAMAN").length, p19Berulang: r.filter((x) => x.jenis === "P19_BERULANG").length };
  });
  await catatAudit({ aksi: "LAPORAN_WASSIDIK", penggunaId: p.id, detail: { dari: dari.toISOString(), sampai: sampai.toISOString(), temuan: rincian.length } });
  return { ringkasan, rincian };
}

/** Kinerja Ahli: waktu respons (surat → diterima) dan penyelesaian (surat → BAP) per bidang & per instansi. */
export async function laporanAhli(p: Pengguna, dari: Date, sampai: Date) {
  if (!PERAN_LAPORAN.includes(p.peran)) throw new Error("Laporan untuk Wassidik/Kasubdit/Direktur");
  const daftar = await db.permintaanAhli.findMany({ where: { perkara: await wherePerkara(p), dibuatPada: { gte: dari, lt: sampai } }, include: { ahli: true, riwayat: true } });
  const bidang = new Map((await db.bidangAhli.findMany()).map((b) => [b.kode, b.nama]));
  const hitung = (xs: typeof daftar) => {
    const waktu = (x: (typeof daftar)[number], s: string) => x.riwayat.find((r) => r.status === s)?.waktu;
    const respons = xs.map((x) => { const a = waktu(x, "DIMINTA"), b = waktu(x, "DITERIMA_AHLI"); return a && b ? (+b - +a) / 86_400_000 : null; }).filter((v): v is number => v !== null);
    const selesai = xs.map((x) => { const a = waktu(x, "DIMINTA"), b = waktu(x, "BAP_SELESAI"); return a && b ? (+b - +a) / 86_400_000 : null; }).filter((v): v is number => v !== null);
    const rata = (v: number[]) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);
    return { permintaan: xs.length, selesai: xs.filter((x) => x.status === "BAP_SELESAI").length, rataRespons: rata(respons), rataSelesai: rata(selesai), lewatTenggat: xs.filter((x) => x.tenggatBap && x.status !== "BAP_SELESAI" && x.tenggatBap < new Date()).length };
  };
  const kelompok = (kunci: (x: (typeof daftar)[number]) => string) => [...new Set(daftar.map(kunci))].sort().map((k) => ({ nama: k, ...hitung(daftar.filter((x) => kunci(x) === k)) }));
  await catatAudit({ aksi: "LAPORAN_AHLI", penggunaId: p.id, detail: { dari: dari.toISOString(), sampai: sampai.toISOString(), permintaan: daftar.length } });
  return { perBidang: kelompok((x) => bidang.get(x.bidangKode) ?? x.bidangKode), perInstansi: kelompok((x) => x.ahli.instansi), total: hitung(daftar) };
}
