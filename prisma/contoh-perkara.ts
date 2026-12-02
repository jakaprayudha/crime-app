/** Perkara contoh (fiktif) untuk pengembangan dan pengujian. Nama & NIK rekaan. */
type Pasal = [uu: string, nomor: string, ext?: { diterapkan?: "LAMA" | "BARU"; alasanPeralihan?: string }];
type Contoh = { pembuat: string; pasal: Pasal[]; input: Record<string, unknown> & { nomorLp: string } };

const dasar = (nomor: string, judul: string, uraian: string, tempus: string, kota = "Jakarta Selatan", prov = "DKI Jakarta") => ({
  nomorLp: `LP/B/${nomor}/XII/2026/SPKT/BARESKRIM`,
  tanggalLp: "2026-12-01",
  judul, uraian, tempusMulai: tempus, locusAlamat: "Jl. Contoh No. 1", locusKota: kota, locusProvinsi: prov,
});
const pelapor = (nama: string) => ({ kunci: "p1", peran: "PELAPOR", jenis: "ORANG", nama, nik: "3174014505900001" });

export const CONTOH_PERKARA: Contoh[] = [
  {
    pembuat: "penyidik", pasal: [["UU_ITE", "28 ayat (1) jo. 45A ayat (1)"]],
    input: { ...dasar("101", "Penipuan daring investasi aset kripto", "Pelapor mentransfer dana melalui aplikasi investasi kripto yang dipromosikan di Instagram; dana tidak dapat ditarik dan akun pelaku hilang.", "2026-10-03T14:00"),
      buktiElektronikUtama: true, indikasiAliranDana: true, nilaiKerugian: "750000000", pihak: [pelapor("Wahyu Hidayat")] },
  },
  {
    pembuat: "penyidik", pasal: [["UU_ITE", "30 jo. 46"]],
    input: { ...dasar("102", "Akses ilegal sistem elektronik bank daerah", "Terdapat akses tidak sah ke server core banking bank daerah melalui kredensial pegawai yang diretas.", "2026-09-15T02:30"),
      buktiElektronikUtama: true, pihak: [{ kunci: "p1", peran: "PELAPOR", jenis: "KORPORASI", nama: "PT Bank Daerah Contoh", nomorIndukBerusaha: "9120001234567" }] },
  },
  {
    pembuat: "penyidik2", pasal: [["UU_ITE", "27A jo. 45 ayat (4)"]],
    input: { ...dasar("103", "Pencemaran nama baik melalui media sosial", "Terlapor mengunggah tuduhan terhadap pelapor di TikTok dan Facebook yang ditonton ribuan akun.", "2026-11-02T20:00"),
      buktiElektronikUtama: true, pihak: [pelapor("Hana Pertiwi")] },
  },
  {
    pembuat: "penyidik", pasal: [["UU_ITE", "27 ayat (2) jo. 45 ayat (3)"], ["UU_TPPU", "3"]],
    input: { ...dasar("104", "Judi daring jaringan internasional", "Situs judi online dengan rekening penampung di beberapa bank; dana dialirkan ke luar negeri.", "2026-08-01T00:00"),
      buktiElektronikUtama: true, indikasiAliranDana: true, nilaiKerugian: "25000000000", pihak: [pelapor("Tim Patroli Siber")] },
  },
  {
    pembuat: "penyidik-um", pasal: [["UU_TIPIKOR", "5 ayat (1)"]],
    input: { ...dasar("105", "Suap pengadaan barang dan jasa", "Rekanan memberikan uang kepada pejabat pembuat komitmen agar memenangkan lelang pengadaan APBN.", "2026-06-10T10:00"),
      pihak: [pelapor("Inspektorat Kementerian"), { kunci: "t1", peran: "TERSANGKA", jenis: "ORANG", nama: "Ir. Gatot Subagyo", penyelenggaraNegara: true }] },
  },
  {
    pembuat: "penyidik-um",
    pasal: [["KUHP_BARU", "477 ayat (1)", { diterapkan: "BARU", alasanPeralihan: "Ancaman maksimum sama (7 tahun); KUHP baru membuka pidana denda kategori V sehingga lebih menguntungkan tersangka." }]],
    input: { ...dasar("106", "Pencurian dengan pemberatan", "Pencurian di rumah korban pada malam hari dengan merusak kunci pintu belakang; perhiasan dan laptop hilang.", "2025-12-20T01:00"),
      pihak: [pelapor("Lestari Ningsih")] },
  },
  {
    pembuat: "penyidik-um", pasal: [["KUHP_BARU", "492"]],
    input: { ...dasar("107", "Penipuan jual beli kendaraan via aplikasi", "Korban membeli mobil melalui aplikasi marketplace, mentransfer uang muka, kemudian penjual tidak dapat dihubungi.", "2026-11-20T09:00"),
      buktiElektronikUtama: true, nilaiKerugian: "85000000", pihak: [pelapor("Yusuf Maulana")] },
  },
  {
    pembuat: "penyidik-um", pasal: [["UU_PA", "76E jo. 82 ayat (1)"]],
    input: { ...dasar("108", "Pencabulan terhadap anak", "Korban berusia 12 tahun dicabuli oleh tetangga di rumah terlapor.", "2026-11-25T16:00", "Bogor", "Jawa Barat"),
      pihak: [pelapor("Ibu korban"), { kunci: "k1", peran: "KORBAN", jenis: "ORANG", nama: "Anak Korban", nik: "3201015203140002" }] },
  },
  {
    pembuat: "penyidik-pmj", pasal: [["UU_ITE", "30 jo. 46"]],
    input: { ...dasar("201", "Phishing akun mobile banking", "Korban menerima tautan phishing lewat WhatsApp, lalu saldo mobile banking berpindah ke rekening lain.", "2026-11-10T11:00"), nomorLp: "LP/B/201/XII/2026/SPKT/PMJ",
      buktiElektronikUtama: true, pihak: [pelapor("Rina Melati")] },
  },
  {
    pembuat: "penyidik-pmj", pasal: [["KUHP_BARU", "466 ayat (1)"]],
    input: { ...dasar("202", "Penganiayaan di tempat parkir", "Terlapor memukul korban hingga luka di kepala setelah cekcok di area parkir pusat perbelanjaan.", "2026-11-28T21:00"), nomorLp: "LP/B/202/XII/2026/SPKT/PMJ",
      pihak: [{ kunci: "k1", peran: "KORBAN", jenis: "ORANG", nama: "Dimas Anggara" }] },
  },
];
