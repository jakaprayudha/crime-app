/** Jalankan: npm run sinkron:organisasi [-- folder-data]. Aman dijalankan berulang (idempoten). */
import { db } from "../src/lib/db";
import { sinkronOrganisasi } from "../src/lib/organisasi/sinkron";
import { bacaDataOrganisasiDariFile } from "../src/lib/organisasi/sumber-file";

async function main() {
  const data = await bacaDataOrganisasiDariFile(process.argv[2]);
  const hasil = await sinkronOrganisasi(data);
  console.log(JSON.stringify(hasil, null, 2));
}

main()
  .catch((e) => {
    console.error("Sinkron gagal:", e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
