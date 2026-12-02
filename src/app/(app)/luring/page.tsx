import { bukaHalaman } from "@/lib/sesi";
import { AplikasiLuring } from "./AplikasiLuring";

/** Mode luring (fase 14): input kronologis & BAP di lapangan tanpa koneksi, sinkron saat online. */
export default async function HalamanLuring() {
  await bukaHalaman("/luring", ["PENYIDIK", "KANIT"]);
  return <AplikasiLuring />;
}
