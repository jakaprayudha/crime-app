/** Hasil standar Server Action untuk formulir. */
export type HasilAksi = { galat?: string; ok?: boolean; pesan?: string } | undefined;

export const pesanGalat = (e: unknown) => (e instanceof Error ? e.message : "Terjadi kesalahan");
