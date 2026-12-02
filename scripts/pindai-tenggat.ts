/** R-04, TH-02, TH-04: peringatan tenggat RTLS & masa tahanan, penandaan pembebasan demi hukum. Jalankan berkala (cron), mis. tiap 15 menit: `npm run notifikasi`. */
import { db } from "../src/lib/db";
import { pindaiTenggat } from "../src/lib/rtls/layanan";
import { pindaiTahanan } from "../src/lib/tahanan/layanan";
import { pindaiBarangBukti } from "../src/lib/barang-bukti/layanan";
import { pindaiAhli } from "../src/lib/ahli/layanan";
import { prosesKiriman } from "../src/lib/kanal/kirim";
(async () => {
  console.log(`${await pindaiTenggat()} notifikasi tenggat RTLS`);
  console.log(`${await pindaiTahanan()} notifikasi/penanda tahanan`);
  console.log(`${await pindaiBarangBukti()} notifikasi barang bukti khusus`);
  console.log(`${await pindaiAhli()} notifikasi tenggat tahap Ahli`);
  console.log(`${await prosesKiriman()} email/SMS terkirim`);
})().finally(() => db.$disconnect());
