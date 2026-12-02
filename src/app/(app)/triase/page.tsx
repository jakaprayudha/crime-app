import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { bukaHalaman } from "@/lib/sesi";
import { PERAN_TRIASE } from "@/lib/peran";
import { cakupan, jalurRoom, teksJalur, wherePerkara } from "@/lib/akses";
import { bolehPutuskanPelimpahan, bolehPutuskanTriase, bolehTerimaPelimpahan } from "@/lib/penempatan/tempatkan";
import type { SkorJenis } from "@/lib/penempatan/skor";
import { FormAksi, Isian } from "@/components/FormAksi";
import { Kartu, Lencana, Peringatan } from "@/components/Ui";
import { konfirmasiTriaseAksi, putuskanPelimpahanAksi } from "./actions";

export default async function HalamanTriase() {
  const p = await bukaHalaman("/triase", [...PERAN_TRIASE, "WASSIDIK"]);
  const where = await wherePerkara(p);
  const triase = await db.perkara.findMany({
    where: { AND: [where, { statusPenempatan: "TRIASE" }] },
    include: { kesatuan: true, dibuatOleh: true, penempatan: { where: { status: "TRIASE" }, orderBy: { dibuatPada: "desc" }, take: 1 } },
    orderBy: { dibuatPada: "asc" },
  });
  const c = await cakupan(p);
  const filterUsulan: Prisma.PenempatanWhereInput = c.jenis === "SEMUA" ? {} : c.jenis === "ROOM" ? { OR: [{ unitAsalId: { in: c.roomIds } }, { pemicu: "PELIMPAHAN_MANUAL", roomUtamaId: { in: c.roomIds } }] } : { id: "-" };
  const usulan = await db.penempatan.findMany({ where: { status: "USULAN_PELIMPAHAN", ...filterUsulan }, include: { perkara: { include: { unit: true } } }, orderBy: { dibuatPada: "asc" } });
  const roomIds = [...triase.flatMap((t) => t.kandidatRoomIds), ...usulan.map((u) => u.roomUtamaId ?? "")];
  const rooms = new Map((await db.room.findMany({ where: { id: { in: roomIds } } })).map((r) => [r.id, r]));

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Triase & pelimpahan</h1>
        <p className="text-sm text-slate-600">
          Perkara yang penempatan otomatisnya ragu-ragu (RM-11) dan usulan pelimpahan karena data perkara berubah (RM-10). Keputusan hanya
          memilih dari usulan sistem dan tercatat di log audit.
        </p>
      </div>

      <Kartu judul={`Antrean triase (${triase.length})`}>
        {triase.length === 0 && <p className="text-sm text-slate-500">Tidak ada perkara di antrean.</p>}
        <div className="space-y-4">
          {await Promise.all(triase.map(async (t) => {
            const pn = t.penempatan[0];
            const skor = ((pn?.skor as { perJenis?: SkorJenis[] } | null)?.perJenis ?? []).filter((s) => s.utama > 0);
            const bisa = await Promise.all(t.kandidatRoomIds.map(async (id) => [id, await bolehPutuskanTriase(p, [id])] as const));
            return (
              <div key={t.id} className="space-y-2 rounded-lg p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/perkara/${t.id}`} className="font-medium underline">{t.nomorLp}</Link>
                  <span className="text-xs text-slate-500">{t.kesatuan.nama} · dibuat {t.dibuatOleh?.nama}</span>
                </div>
                <p className="text-sm">{t.judul}</p>
                {pn && <p className="text-xs text-slate-600">{pn.alasan}</p>}
                {skor.length > 0 && <p className="text-xs">Skor: {skor.map((s) => `${s.jenis} ${s.utama}`).join(" · ")}</p>}
                {bisa.some(([, b]) => b) ? (
                  <FormAksi aksi={konfirmasiTriaseAksi} tombol="Tetapkan room" varian="sekunder" className="space-y-2">
                    <input type="hidden" name="perkaraId" value={t.id} />
                    <fieldset className="flex flex-wrap gap-4 text-sm">
                      {bisa.map(([id, b]) => (
                        <label key={id} className={`flex items-center gap-2 ${b ? "" : "text-slate-400"}`}>
                          <input type="radio" name="roomId" value={id} disabled={!b} /> {rooms.get(id)?.nama}{!b && " (di luar wewenang Anda)"}
                        </label>
                      ))}
                    </fieldset>
                    <Isian label="Catatan keputusan" name="catatan" />
                  </FormAksi>
                ) : (
                  <p className="text-xs text-slate-500">Usulan: {t.kandidatRoomIds.map((id) => rooms.get(id)?.nama).join(", ")} — menunggu Kasubdit/Direktur room kandidat.</p>
                )}
              </div>
            );
          }))}
        </div>
      </Kartu>

      <Kartu judul={`Usulan pelimpahan (${usulan.length})`}>
        {usulan.length === 0 && <p className="text-sm text-slate-500">Tidak ada usulan.</p>}
        <div className="space-y-4">
          {await Promise.all(usulan.map(async (u) => {
            const bisa = u.pemicu === "PELIMPAHAN_MANUAL" ? await bolehTerimaPelimpahan(p, u.roomUtamaId) : await bolehPutuskanPelimpahan(p, u.unitAsalId);
            const asal = u.perkara.unit ? teksJalur(await jalurRoom(u.perkara.unit)) : "—";
            return (
              <div key={u.id} className="space-y-2 rounded-lg p-4 ring-1 ring-slate-200">
                <Link href={`/perkara/${u.perkaraId}`} className="font-medium underline">{u.perkara.nomorLp}</Link> <Lencana warna="biru">{u.pemicu === "PELIMPAHAN_MANUAL" ? "usulan atasan — keputusan room tujuan" : "usulan"}</Lencana>
                <p className="text-sm">{u.perkara.judul}</p>
                <p className="text-sm">Dari <b>{asal}</b> ke <b>{rooms.get(u.roomUtamaId ?? "")?.nama}</b></p>
                <p className="text-xs text-slate-600">{u.alasan}</p>
                {bisa ? (
                  <FormAksi aksi={putuskanPelimpahanAksi} tombol="Simpan keputusan" varian="sekunder" className="space-y-2">
                    <input type="hidden" name="penempatanId" value={u.id} />
                    <fieldset className="flex gap-4 text-sm">
                      <label className="flex items-center gap-2"><input type="radio" name="keputusan" value="setuju" required /> Setujui pelimpahan</label>
                      <label className="flex items-center gap-2"><input type="radio" name="keputusan" value="tolak" /> Tolak (perkara tetap)</label>
                    </fieldset>
                    <Isian label="Catatan / alasan (wajib bila menolak)" name="catatan" />
                  </FormAksi>
                ) : (
                  <Peringatan warna="biru">Menunggu keputusan atasan room asal.</Peringatan>
                )}
              </div>
            );
          }))}
        </div>
      </Kartu>
    </div>
  );
}
