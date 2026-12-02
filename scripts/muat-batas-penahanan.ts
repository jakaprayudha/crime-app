import { db } from "../src/lib/db";
import { muatBatasPenahanan } from "../src/lib/tahanan/muat";
muatBatasPenahanan().then((n) => console.log(`${n} tahap batas penahanan dimuat`)).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
