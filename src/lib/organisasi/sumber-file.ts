import { readFile } from "node:fs/promises";
import path from "node:path";
import { skemaKonfigurasi, skemaPersonel, skemaStruktur, type DataOrganisasi } from "./sinkron";

/** Adapter sumber data: file JSON di data/organisasi. Diganti adapter API aplikasi internal di fase 15. */
export async function bacaDataOrganisasiDariFile(dir = path.join(process.cwd(), "data/organisasi")): Promise<DataOrganisasi> {
  const baca = async (f: string) => JSON.parse(await readFile(path.join(dir, f), "utf8"));
  return {
    konfigurasi: skemaKonfigurasi.parse(await baca("konfigurasi-room.json")),
    struktur: skemaStruktur.parse(await baca("struktur.json")),
    personel: skemaPersonel.parse(await baca("personel.json")),
  };
}
