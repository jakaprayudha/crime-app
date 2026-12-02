import type { Room } from "@prisma/client";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { LABEL_PERAN, PERAN_LIHAT_ROOM } from "@/lib/peran";
import { cakupan, jalurRoom, konfigurasiUntukRoom, teksJalur } from "@/lib/akses";

const LABEL_TINGKAT = { KESATUAN: "Kesatuan", DIREKTORAT: "Direktorat", SUBDIT: "Subdit", UNIT: "Unit" } as const;

export default async function HalamanRoom() {
  const p = await bukaHalaman("/room", PERAN_LIHAT_ROOM);
  const c = await cakupan(p);

  if (c.jenis === "TIDAK_ADA") {
    return <p className="text-sm text-slate-600">{c.alasan}.</p>;
  }

  const rooms: Room[] =
    c.jenis === "SEMUA"
      ? await db.room.findMany({ where: { aktif: true }, orderBy: { kode: "asc" } })
      : await db.room.findMany({ where: { id: { in: c.roomIds }, aktif: true }, orderBy: { kode: "asc" } });
  const ids = rooms.map((r) => r.id);
  const [anggota, jumlahPerkara, sinkronTerakhir] = await Promise.all([
    db.pengguna.findMany({ where: { roomId: { in: ids }, aktif: true }, orderBy: [{ peran: "asc" }, { nama: "asc" }] }),
    db.perkara.groupBy({ by: ["unitId"], where: { unitId: { in: ids } }, _count: true }),
    db.auditLog.findFirst({ where: { aksi: "SINKRON_ORGANISASI" }, orderBy: { id: "desc" } }),
  ]);
  const akarKode = c.jenis === "ROOM" ? c.akar.kode : "";
  const kedalamanAkar = akarKode ? akarKode.split(".").length : 1;
  const konfig = c.jenis === "ROOM" ? await konfigurasiUntukRoom(c.akar) : null;
  const jalur = c.jenis === "ROOM" ? teksJalur(await jalurRoom(c.akar)) : "Semua room (hanya baca)";

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Room</h1>
        <p className="text-sm text-slate-600">{jalur}</p>
        <p className="mt-2 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
          Room dan anggotanya dibentuk otomatis dari data struktur organisasi dan data personel; perkara masuk ke room
          berdasarkan analisis data perkara. Tidak ada input room manual.
          {sinkronTerakhir && ` Sinkronisasi terakhir: ${sinkronTerakhir.waktu.toLocaleString("id-ID")}.`}
        </p>
      </div>

      {konfig && (
        <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="font-medium">
            Konfigurasi {konfig.konfig.nama}{" "}
            <span className="text-xs font-normal text-slate-500">
              versi {konfig.konfig.versi}
              {konfig.diwarisiDari.id !== (c.jenis === "ROOM" ? c.akar.id : "") && ` · diwarisi dari ${konfig.diwarisiDari.nama}`}
            </span>
          </h2>
          <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="text-slate-500">Lingkup perkara</dt><dd>{konfig.konfig.lingkupPerkara}</dd>
            <dt className="text-slate-500">Dasar hukum khusus</dt><dd>{konfig.konfig.dasarHukumKhusus.join("; ") || "KUHP baru"}</dd>
            <dt className="text-slate-500">Ahli default</dt><dd>{konfig.konfig.ahliDefault.join(", ")}</dd>
            <dt className="text-slate-500">Template khusus</dt><dd>{konfig.konfig.templateKhusus.join("; ")}</dd>
            <dt className="text-slate-500">Checklist tambahan</dt><dd>{konfig.konfig.checklistTambahan.join("; ")}</dd>
            <dt className="text-slate-500">Tenggat standar RTLS</dt><dd>{konfig.konfig.tenggatRtlsHari} hari</dd>
          </dl>
        </section>
      )}

      <section className="rounded-xl bg-white ring-1 ring-slate-200">
        <ul className="divide-y divide-slate-100">
          {rooms.map((r) => {
            const indent = c.jenis === "SEMUA" ? r.kode.split(".").length - 1 : r.kode.split(".").length - kedalamanAkar;
            const ang = anggota.filter((a) => a.roomId === r.id);
            const jml = jumlahPerkara.find((j) => j.unitId === r.id)?._count;
            return (
              <li key={r.id} className="px-5 py-3" style={{ paddingLeft: `${1.25 + indent * 1.5}rem` }}>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-medium">{r.nama}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{LABEL_TINGKAT[r.tingkat]}</span>
                  {r.tingkat === "UNIT" && <span className="text-xs text-slate-500">{jml ?? 0} perkara</span>}
                </div>
                {ang.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-sm text-slate-600">
                    {ang.map((a) => (
                      <li key={a.id}>
                        {a.pangkat} {a.nama} — {a.jabatan} <span className="text-xs text-slate-400">({LABEL_PERAN[a.peran]})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
