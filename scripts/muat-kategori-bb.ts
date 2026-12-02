import { db } from "../src/lib/db";
import { muatKategoriBb } from "../src/lib/barang-bukti/muat";
muatKategoriBb().then((n) => console.log(`${n} kategori barang bukti dimuat`)).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
