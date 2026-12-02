import { db } from "../src/lib/db";
import { muatBidangAhli } from "../src/lib/ahli/muat";
muatBidangAhli().then((n) => console.log(`${n} bidang Ahli dimuat`)).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
