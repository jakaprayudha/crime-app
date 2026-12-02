import { db } from "../src/lib/db";
import { muatJenisDokumen } from "../src/lib/dokumen/muat";
muatJenisDokumen().then((n) => console.log(`${n} jenis dokumen dimuat`)).finally(() => db.$disconnect());
