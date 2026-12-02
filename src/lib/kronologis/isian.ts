/** Bentuk isian formulir entri kronologis — dipakai server & klien. */
export type IsianEntri = {
  jalur: "PERISTIWA" | "PENANGANAN";
  waktuMulai: string;
  waktuSelesai: string;
  perkiraan: boolean;
  tempat: string;
  lintang: string;
  bujur: string;
  perbuatan: string;
  pihakIds: string[];
  unsurIds: string[];
  sumber: { dokumenId: string; halaman: string; kutipan: string }[];
};

export const entriKosong: IsianEntri = { jalur: "PERISTIWA", waktuMulai: "", waktuSelesai: "", perkiraan: false, tempat: "", lintang: "", bujur: "", perbuatan: "", pihakIds: [], unsurIds: [], sumber: [] };

