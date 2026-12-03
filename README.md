# Sistem Berkas Perkara — aplikasi web

Implementasi [PRD](docs/PRD.md) sesuai [ROADMAP](docs/ROADMAP.md). Panduan deploy: [Vercel](docs/DEPLOY-VERCEL.md) · [Hostinger (paket Business)](docs/DEPLOY-HOSTINGER.md).
Stack: Next.js 15 (App Router) + TypeScript, PostgreSQL, Prisma 6, Tailwind CSS 4.

## Menjalankan

```bash
cp .env.example .env        # isi DATABASE_URL dan KUNCI_ENKRIPSI
createdb berkas_perkara
npm install
npm run db:migrate          # buat tabel + trigger log audit
npm run db:seed             # sinkron organisasi + data hukum + jenis dokumen + akun manual + perkara contoh (hanya pengembangan)
npm run ocr:unduh-bahasa    # sekali per server: data bahasa OCR (Indonesia + Inggris) ke data/ocr
npm run dev                 # http://localhost:3000
```

## Akun contoh

Kata sandi semua akun: `Rahasia#2026Dev`. Saat login pertama, setiap akun wajib mengaktifkan
verifikasi dua langkah: pindai QR dengan Google/Microsoft Authenticator.

| ID pengguna | Peran | Room (dari data personel) |
|---|---|---|
| `penyidik`, `kanit` | Penyidik, Kanit | Bareskrim › Dit Tipidsiber › Subdit I › Unit 1 |
| `penyidik2` | Penyidik | … › Subdit I › Unit 2 |
| `kasubdit` / `direktur` / `mindik` | Kasubdit / Direktur / Mindik | Dit Tipidsiber |
| `penyidik-um` / `kasubdit-um` / `direktur-um` | Penyidik / Kasubdit / Direktur | Dit Tipidum |
| `penyidik-kor`, `penyidik-ppa`, `penyidik-eksus`, `penyidik-narkoba` | Penyidik | Dit Tipidkor / PPA-PPO / Eksus / Narkoba |
| `penyidik-pmj`, `kasubdit-pmj-siber` | Penyidik, Kasubdit | Polda Metro Jaya › Ditreskrimsus › Subdit Siber |
| `penyidik-pmj-um`, `penyidik-pmj-ppa` | Penyidik | Polda Metro Jaya › Ditreskrimum › Jatanras / Renakta |
| `wassidik` | Wassidik | lintas room (hanya baca) |
| `ahli` | Ahli (akun manual) | — |
| `tim-hukum` | Pengelola aturan (akun manual) | mengelola basis data hukum |

Perkara contoh (101–108, 201–202) dibuat lewat mesin penempatan, jadi room-nya ditentukan otomatis. Perkara 107 (penipuan via
aplikasi dengan pasal KUHP umum) sengaja masuk **antrean triase**. Untuk mencobanya, masuk sebagai `kasubdit-um` atau `kasubdit` lalu buka menu *Triase & pelimpahan*.

Untuk pengembangan lokal tanpa 2FA, set `WAJIB_2FA="false"` di `.env`.

**Mode demo (MVP).** Di halaman login ada panel *Masuk cepat* berisi akun contoh. Satu klik langsung masuk tanpa sandi dan 2FA, dan login itu tetap tercatat di log audit sebagai `LOGIN_DEMO`.
- Saat `next dev`, mode ini aktif otomatis.
- Di build produksi, mode ini mati, kecuali `MODE_DEMO="true"` diset. Set ini hanya untuk server demo yang berisi data contoh.
- `MODE_DEMO="false"` mematikannya di semua lingkungan.
- Daftar akunnya ada di `src/lib/demo.ts`.

## Room & personel (fase 1)

Room **tidak pernah dibuat lewat menu**. Room dan anggotanya dibentuk dari data organisasi:

- `data/organisasi/struktur.json`: Kesatuan → Direktorat → Subdit → Unit. Kode hierarkis bertitik, dan `jenis` menentukan konfigurasi.
- `data/organisasi/personel.json`: NRP, jabatan, kode satuan. **Peran diturunkan dari jabatan** (Direktur, Kasubdit, Kanit, Mindik, Penyidik, Pengawas Penyidikan).
- `data/organisasi/konfigurasi-room.json`: konfigurasi per jenis (dasar hukum khusus, Ahli default, template, checklist, tenggat RTLS). Subdit dan unit mewarisi dari induk terdekat.

```bash
npm run sinkron:organisasi   # idempoten; jalankan setiap data organisasi berubah
```

Hasil sinkronisasi:
- **Personel pindah unit atau berganti jabatan:** room dan peran ikut berubah, sesinya dihapus (wajib login ulang).
- **Personel hilang dari data:** dinonaktifkan. Akun manual (Ahli, tim hukum) tidak ikut tersentuh.
- **Room hilang dari data:** dinonaktifkan, tidak dihapus.
- **Struktur tidak sah:** seluruh sinkronisasi ditolak.
- **Jabatan tak dikenal:** personel dilewati dan muncul di peringatan.

Semua perubahan tercatat di log audit (`SINKRON_ORGANISASI`). Adapter sumber data ada di
`src/lib/organisasi/sumber-file.ts` dan akan diganti API aplikasi internal (fase 15).

**Cakupan akses** (`src/lib/akses.ts`, RM-02). Semua query perkara wajib lewat `wherePerkara()`/`ambilPerkaraTerlihat()`.
Perkara di luar cakupan menghasilkan 404 dan dicatat `AKSES_DITOLAK`. Matriks hak akses PRD ada di `src/lib/matriks-akses.ts`.

**Penomoran surat** (RM-08): format per direktorat diatur Mindik di menu *Penomoran surat*. `ambilNomorSurat()` aman untuk permintaan bersamaan.

**Belum diputuskan:** akun personel baru di produksi dibuat tanpa kata sandi yang bisa dipakai. Mekanisme aktivasinya (SSO aplikasi internal atau aktivasi oleh Mindik) masih perlu diputuskan.

## Basis data hukum (fase 2)

Menu *Basis data hukum* dikelola oleh `tim-hukum`. Penyidik, atasan, dan Wassidik hanya bisa membaca.

- **UU, pasal, unsur, dan ancaman.** Setiap pasal punya **versi**: draf → terbit dengan *tanggal berlaku*. Versi terbit tidak bisa diubah lagi, dan perubahan berikutnya selalu menjadi versi baru. Tanggal berlaku tidak boleh di masa lalu, kecuali untuk versi pertama.
- **Kategori denda I–VIII** juga berversi. Ancaman pidana menampilkan kategori beserta nominalnya.
- **Pemetaan pasal KUHP lama → baru** dipakai untuk aturan peralihan.
- **Aturan penempatan room (RM-12):** aturan sinyal → jenis room → bobot, ditambah ambang skor. Aturan dibuat sebagai draf, dicoba dengan **simulasi**, lalu diterbitkan.
- **Data awal** ada di `data/hukum/*.json` dan dimuat dengan `npm run muat:hukum`. Pemuat ini hanya menambahkan data yang belum ada, jadi perubahan dari UI tidak tertimpa. **Semua pasal masih contoh dan wajib diverifikasi tim hukum.**

## Perkara & penempatan otomatis (fase 3)

- **Formulir perkara tidak punya pilihan room.** Isinya: data LP, tempus dan locus, pasal (dicari dari basis data, unsur dan ancaman tampil otomatis), pihak (orang atau korporasi beserta pengurusnya), serta bukti dan kerugian.
- **Peralihan (B-02).** Kalau tempus sebelum 2 Januari 2026, pasal KUHP lama dan baru tampil berdampingan, disertai saran mana yang ancamannya lebih ringan. Penyidik wajib memilih pasal yang diterapkan dan mengisi alasannya. Pasal UU khusus yang belum berlaku pada tempus ditolak (asas legalitas).
- **NIK** dienkripsi AES-GCM, ditambah HMAC untuk pencarian. Tanggal lahir dan jenis kelamin diturunkan dari NIK. Nama anak dan korban kekerasan seksual disamarkan di semua tampilan.
- **Mesin penempatan** (`src/lib/penempatan/`) menghitung skor dari sinyal yang cocok:
  - *keyakinan = dominasi × kecukupan*.
  - Kalau keyakinan cukup, perkara masuk ke room jenis tersebut **di kesatuan pembuat** (Bareskrim atau Polda), ke unit dengan beban paling ringan yang punya penyidik.
  - Kalau keyakinan di bawah ambang, sinyalnya bertentangan, atau room tujuan tidak ada di kesatuan itu, perkara masuk **triase**. Kasubdit atau Direktur room kandidat lalu memilih **dari usulan sistem**.
  - Kalau data berubah dan menunjuk room lain, sistem membuat **usulan pelimpahan** untuk diputuskan atasan room asal. Usulan yang sama persis dan sudah pernah ditolak tidak diajukan lagi.
  - Setiap penempatan menyimpan alasan, skor, dan versi aturan yang dipakai, dan semuanya tercatat di log audit.

## Berkas & dokumen (fase 4)

Tab **Berkas** pada setiap perkara menampilkan 10 bagian berkas sesuai PRD. Sampul dan daftar isi dibuat otomatis. Jenis dokumen beserta bagiannya ada di `data/berkas/jenis-dokumen.json` (`npm run muat:berkas`).

- **Unggah:** file PDF, PNG, JPG, TXT, DOCX, atau XLSX, maksimal 25 MB (`UKURAN_MAKS_MB`). Jenis file dikenali **dari isinya**, jadi file EXE atau HTML yang diberi ekstensi `.pdf` ditolak.
- **Penyimpanan:** file disimpan di `storage/` (`PENYIMPANAN_DIR`) dalam keadaan **terenkripsi AES-256-GCM**. Penyimpanannya berbasis SHA-256, dan isi dengan hash yang sama hanya disimpan sekali.
- **Integritas:** setiap kali file dibuka, hash-nya diperiksa ulang. File yang berubah di disk menghasilkan HTTP 409 dan tercatat sebagai `INTEGRITAS_GAGAL`.
- **Versi:** setiap unggahan ulang menjadi versi baru dan wajib disertai catatan perubahan. Versi lama tetap tersimpan dan bisa diunduh. Dokumen tidak pernah dihapus permanen: penghapusan hanya menandai dokumen sebagai dihapus dan wajib disertai alasan.
- **OCR:** berjalan di latar belakang dengan `after()`:
  - Teks PDF diambil langsung dari text layer.
  - Halaman PDF hasil pindaian dirender, lalu di-OCR.
  - Gambar langsung di-OCR.
  - Semuanya berjalan tanpa paket sistem (tesseract.js, pdfjs-dist, @napi-rs/canvas).
  - Kalau tanggal atau nomor surat dikosongkan saat unggah, keduanya dibaca dari teks dan diberi tanda "dari OCR".
  - Antrean yang tertinggal (misalnya karena server dimulai ulang) diproses dengan `npm run ocr`.
- **Jejak audit:** setiap unggah, lihat, unduh, perubahan metadata, hapus, dan OCR tercatat dan tampil di halaman dokumen.
- **Hak akses:** Penyidik dan Kanit di unit pemilik bisa mengubah. Atasan dan Wassidik hanya membaca. Mindik hanya melihat sampul dan daftar isi.

## Kronologis (fase 5)

Tab **Kronologis** menampilkan timeline dua jalur, **peristiwa** dan **penanganan**, yang bisa disaring per pihak, unsur, jalur, dan tingkat keyakinan.

- **Isi entri:** waktu (bisa berupa rentang atau perkiraan), tempat (bisa disertai koordinat), pihak, perbuatan, unsur pasal, dan sumber (dokumen beserta halaman dan kutipan). Entri peristiwa **wajib** memuat tempat, pihak, dan unsur.
- **K-01 Keyakinan:** tanpa sumber berarti **belum didukung bukti**. Satu dokumen berarti satu sumber, dan dua dokumen atau lebih berarti dikonfirmasi. Penyidik juga bisa menandai entri sebagai bertentangan. Kalau dokumen sumber dihapus, keyakinan dihitung ulang.
- **K-03 Tempus:** tempus delicti perkara diturunkan dari entri peristiwa yang tertaut unsur. Kalau rezim KUHP berubah karenanya, perkara diberi tanda "pasal perlu ditinjau" dan penempatan room dianalisis ulang. Di formulir perkara, tempus terkunci.
- **K-04 Ekspor:** tersedia dalam format naratif (`.txt`, untuk resume) dan tabel (`.csv`). Nama pihak rentan disamarkan, dan setiap ekspor tercatat di log audit.
- **K-06 Entri otomatis:** entri penanganan dibuat otomatis dari dokumen (Sprindik, SPDP, BAP, berita acara, dan sejenisnya) memakai templat per jenis dokumen. Entri otomatis ikut berubah atau hilang bersama dokumennya.

## Kelengkapan berkas (fase 6)

Tab **Kelengkapan** memuat matriks unsur, checklist, tombol kirim, dan ekspor PDF.

- **B-03 Matriks unsur × alat bukti:** setiap unsur dari pasal yang *diterapkan* ditautkan ke dokumen berkas sebagai alat bukti. Jenis alat bukti terisi otomatis dari jenis dokumen (BAP saksi → keterangan saksi, BA akuisisi → bukti elektronik, dan seterusnya) dan bisa dipilih manual.
  - Unsur **terbukti** bila didukung ≥ 2 dokumen aktif. Kuning bila keduanya satu jenis alat bukti (tidak menghalangi kirim).
  - Dokumen yang dihapus otomatis tidak dihitung.
  - Dokumen sumber kronologis yang tertaut unsur tampil sebagai **saran** satu klik.
- **B-04 Checklist** (merah / kuning / hijau):
  - dokumen wajib (`wajibBerkas` di `data/berkas/jenis-dokumen.json`) dan BAP tersangka untuk setiap tersangka;
  - pasangan surat perintah ↔ berita acara (`pasangan`), per pihak bila jenisnya menyebut pihak;
  - formil tiap dokumen (`formil`: tanda tangan, cap, tanggal, nomor). Penyidik mencocokkan dengan fisik di halaman dokumen. Tanggal/nomor hasil OCR berstatus kuning sampai dicocokkan. **Unggah versi baru mereset tanda tangan & cap.**
  - pasal perlu ditinjau, matriks unsur, kronologis (kuning), checklist tambahan room (RM-03, diperiksa manual; "tidak relevan" wajib alasan), dan petunjuk P-19 yang belum dipenuhi.
- **US-07 Kirim berkas:** tombol nonaktif selama ada unsur < 2 alat bukti atau butir merah (diperiksa ulang di server). PDF yang dikirim disimpan utuh (terenkripsi + SHA-256) dan bisa diunduh lagi. Status perkara: Penyidikan → Berkas dikirim → P-19 / P-21.
- **B-07 Ekspor PDF:** sampul, daftar isi bernomor halaman, lalu 10 bagian berurutan: PDF digabung, gambar ditempel, TXT dicetak, kronologis naratif, dan lampiran matriks unsur di bagian resume. Setiap halaman diberi "Nomor LP — Halaman n dari N". DOCX/XLSX diganti halaman keterangan berisi SHA-256. File yang gagal cek integritas membatalkan ekspor.

## RTLS & notifikasi (fase 7)

Tab **RTLS** memuat goal perkara (target P-21), goal per unsur (dari matriks), dan daftar tindakan.

- **Tindakan:** uraian, sumber kebutuhan, unsur target, PJ (penyidik/Kanit unit), tenggat. Tenggat bawaan diambil dari konfigurasi room (`tenggatRtlsHari`) dan tidak boleh melewati target P-21.
- **R-02:** tindakan baru berstatus *menunggu persetujuan* dan belum bisa dijalankan. Penyetuju: Kanit, Kasubdit, Direktur dalam cakupan. **Pembuat tidak bisa menyetujui tindakannya sendiri** (tindakan yang diajukan Kanit disetujui Kasubdit). Penolakan wajib alasan; tindakan yang ditolak diperbaiki lalu diajukan ulang. Perubahan tenggat wajib alasan dan tercatat di riwayat dan log audit.
- **R-03:** status *Selesai* hanya bila ada dokumen bukti aktif yang ditautkan. Bila bukti terakhir dihapus/dilepas, tindakan dibuka kembali.
- **B-08 P-19:** dicatat di tab Kelengkapan (nomor, tanggal, petunjuk per baris). Setiap petunjuk menjadi tindakan RTLS bersumber P-19 dengan tenggat 14 hari (`HARI_PEMENUHAN_P19`). Berkas tidak bisa dikirim ulang sebelum semuanya selesai.
- **R-04 Notifikasi dalam aplikasi** (menu *Notifikasi* di kepala halaman): H-7, H-3, H-1, dan lewat tenggat ke PJ dan atasannya, masing-masing sekali per tenggat. Juga: permintaan persetujuan, keputusan, perubahan tenggat, tindakan terhambat/selesai/dibuka kembali, berkas dikirim, P-19 masuk, P-21. Isi notifikasi tidak memuat nama pihak.
  - Pemindaian tenggat berjalan otomatis di latar belakang saat aplikasi dipakai (maks. 5 menit sekali). Di produksi, jadwalkan juga `npm run notifikasi` (mis. cron tiap jam).
  - Peringatan masa penahanan menyusul di fase 9.

## Dasbor & laporan (fase 8)

Menu **Dasbor** (Penyidik, Kanit, Kasubdit, Direktur, Wassidik) dengan cakupan sesuai room masing-masing.

- **Angka dasbor = jumlah di daftar perkara (US-06).** Dasbor dan halaman Perkara memakai filter yang sama (`whereDaftar` di `src/lib/dasbor.ts`). Setiap angka bisa diklik dan membuka daftar dengan saringan yang sesuai (`/perkara?status=…` atau `?unitId=…`).
- **RM-06 per room:** perkara aktif, per status (triase, penyidikan, berkas dikirim, P-19, P-21), % RTLS tepat waktu, rata-rata P-19 per berkas, dan tabel per room untuk atasan.
  - *RTLS tepat waktu* = tindakan selesai sampai hari tenggat ÷ (semua yang selesai + yang belum selesai tetapi sudah lewat tenggat). Tindakan yang belum jatuh tempo belum dinilai.
  - *Rata-rata P-19* = jumlah P-19 ÷ jumlah perkara yang berkasnya pernah dikirim.
  - Permintaan Ahli tertunda (fase 11) dan batas penahanan (fase 9) tampil sebagai "—" sampai modulnya ada.
- **R-05 / US-03:** progres per perkara (% unsur terbukti, % RTLS selesai), tingkat risiko (merah: tindakan lewat tenggat atau target P-21 terlampaui; kuning: tindakan ≤ H-3 atau target P-21 ≤ 14 hari), daftar tindakan lewat/≤ H-3, jumlah yang menunggu persetujuan, dan tindakan milik pengguna.
- **Laporan bulanan per room** (`/dasbor/laporan`, unduh CSV): perkara masuk (tanggal LP), selesai P-21, tunggakan akhir bulan, dan rata-rata waktu penyelesaian (tanggal LP → P-21). Kolom SP3 dan RJ terisi setelah fase 14.
- **Beranda** menampilkan ringkasan dan tindakan RTLS milik pengguna.

## Tahanan (fase 9)

Tab **Tahanan** pada setiap perkara (Penyidik, Kanit, dan Mindik mencatat; atasan dan Wassidik melihat).

- **Batas waktu dapat dikonfigurasi** di `data/hukum/batas-penahanan.json` (`npm run muat:penahanan`): tahap, jumlah hari, pejabat pemberi, urutan yang sah, kelompok (dewasa/anak), syarat khusus, dan jenis surat dasar. **Angka saat ini masih sementara** (KUHAP lama Pasal 19, 24, 29 dan UU SPPA Pasal 33) dan ditandai belum diverifikasi sampai tim hukum mengonfirmasi angka KUHAP baru. Jumlah hari disalin ke setiap tahap saat dicatat, sehingga perubahan konfigurasi tidak berlaku surut.
- **TH-01 Pencatatan:** penangkapan/penahanan per tersangka, dengan jenis tahanan, lokasi, waktu mulai, dan **surat dasar wajib** (SP Kap, SP Han, surat perpanjangan) yang ditujukan kepada tersangka yang sama. Tersangka anak (< 18 tahun saat ditahan) otomatis memakai batas anak.
- **TH-02 Penghitung:** penangkapan = × 24 jam; penahanan = hari kalender WIB, berakhir pukul 24.00 hari terakhir; perpanjangan selalu menyambung tanpa jeda. Halaman menampilkan sisa waktu, lama dalam tahanan, dan batas maksimum bila semua perpanjangan dikabulkan.
- **TH-03 Pengajuan perpanjangan:** dibuat dari formulir, surat permintaannya diunduh sebagai PDF dari templat, lalu keputusan (dikabulkan dengan surat perpanjangan / ditolak dengan alasan) dicatat.
- **TH-04 Pembebasan demi hukum:** tahanan yang masanya habis tanpa tahap lanjutan **ditandai otomatis** (saat pemindaian dan saat halaman dibuka). Unit, atasan, dan Wassidik diberi tahu. Perpanjangan tidak bisa lagi dicatat sepihak. Penanda hanya bisa diabaikan bila surat perpanjangan bertanggal sebelum masa berakhir, diajukan dengan alasan, dan **disetujui atasan yang bukan pengaju**.
- **Pembebasan / Tahap II:** wajib surat/berita acara pengeluaran tahanan. Pembebasan setelah batas waktu dicatat sebagai pelanggaran (jam keterlambatan) dan diberitahukan ke Wassidik.
- **B-05 / R-04 Peringatan:** H-7, H-3, H-1 sebelum masa penahanan berakhir dan < 6 jam sebelum penangkapan berakhir, ke unit dan atasan, berisi saran tindakan (ajukan perpanjangan / bebaskan). Tanpa nama tersangka.
- **Integrasi:** kartu *Mendekati batas penahanan* di dasbor dan risiko per perkara; butir merah di checklist kelengkapan bila ada tahanan yang harus dibebaskan; tenggat bawaan RTLS tidak melewati akhir masa tahanan.
- `npm run notifikasi` sekarang juga memindai tahanan. Di produksi jadwalkan cukup rapat (mis. tiap 15 menit) karena masa penangkapan dihitung per jam.

## Barang bukti (fase 10)

Tab **Barang bukti** pada setiap perkara dan menu **Pindai barang bukti** (`/bb`). Penyidik/Kanit unit dan Mindik (gudang) mengelola; atasan dan Wassidik melihat.

- **BB-01 Registrasi:** nama, kategori, jumlah, ciri, pihak asal, waktu sita, lokasi simpan, foto, dan tautan ke **berita acara penyitaan (wajib)** serta izin/persetujuan pengadilan. Setiap barang mendapat label unik (`BB-YYYYMM-XXXXXX`) yang dicetak sebagai **QR** (halaman *Label QR*). QR berisi URL `/bb/<label>`; atur `URL_APLIKASI` bila aplikasi diakses lewat domain publik.
- **BB-02 Rantai penguasaan:** setiap perpindahan dicatat (waktu, pengirim, penerima, lokasi, dokumen dasar). Hanya **pemegang saat ini** yang dapat menyerahkan.
  - Serah terima internal (ke penyidik unit atau Mindik/gudang) baru berlaku setelah **penerima memindai QR** (atau mengetik label dari barang fisik). Label yang salah ditolak dan dicatat.
  - Serah terima ke pihak luar (Labfor, Ahli, Rupbasan, pemilik, Kejaksaan) wajib berita acara/surat yang sesuai; barang kembali dari pihak luar wajib BA serah terima atau hasil lab.
  - Setiap mutasi selesai diberi **hash berantai** (SHA-256 mutasi sebelumnya + isi), sehingga perubahan langsung di database terdeteksi; sistem juga memeriksa pemegang bersambung. Status "rantai utuh" tampil di daftar, detail, dan PDF berkas.
- **BB-03 Bukti elektronik:** wajib nilai hash dari berita acara akuisisi (SHA-256/SHA-1/MD5). Salinan forensik (bila ≤ batas unggah) disimpan terenkripsi dan **harus cocok** dengan hash akuisisi. Hash diperiksa ulang setiap kali salinan dibuka/diunduh dan setiap kali barang dikirim ke Labfor/Ahli; tidak cocok → pengiriman diblokir, kejadian dicatat, unit/atasan/Wassidik diberi tahu, checklist merah.
- **BB-04 Status:** disita, diperiksa (Labfor/Ahli), dititipkan, dikembalikan, dimusnahkan, diserahkan Tahap II — masing-masing dengan dokumen dasar (6 jenis dokumen baru). **Pengembalian dan pemusnahan wajib persetujuan atasan** (bukan pengaju). Status akhir menutup rantai.
- **BB-05 Penanganan khusus:** kategori & panduan di `data/hukum/kategori-bb.json` (`npm run muat:bb`): narkotika, bahan kimia, senjata/bahan peledak, uang, barang mudah rusak. Registrasi wajib mencatat penanganan yang dilakukan; unit, atasan, dan gudang diberi tahu; kategori dengan batas hari (mis. mudah rusak 3 hari, narkotika 7 hari) memicu pengingat H-1 dan lewat batas.
- **Integrasi:** PDF berkas bagian 7 memuat *Daftar barang bukti & rantai penguasaan*; checklist kelengkapan menandai hash tidak cocok (merah), serah terima tertunda dan salinan di luar sistem (kuning).

## Ahli & portal Ahli (fase 11)

- **A-01 Direktori Ahli** (`/ahli`, lintas room): bidang, instansi, sertifikasi + masa berlaku, pernyataan konflik; dikelola Mindik / tim hukum, yang juga membuat **akun portal** (kata sandi awal tampil sekali, 2FA wajib). **RM-07:** favorit per room tampil paling atas.
- **A-02 Bidang & templat pertanyaan** di `data/hukum/bidang-ahli.json` (`npm run muat:ahli`); bidang disarankan dari UU pasal yang disangkakan (berlabel *saran*).
- **Alur 8 langkah** (tab **Ahli** di perkara):
  1. permintaan otomatis membuat tindakan RTLS "Minta keterangan Ahli" (atau memakai tindakan yang ada);
  2. Ahli dengan **sertifikasi kedaluwarsa atau konflik kepentingan** (NIK/nama sama dengan pihak, instansi = korporasi pihak, atau konflik yang dinyatakan) tidak dapat dipilih — percobaan dicatat;
  3. **setiap pertanyaan wajib tertaut unsur pasal** (US-04), templat per bidang;
  4. persetujuan Kanit; **berbiaya → Kasubdit/Direktur**; pengaju tidak bisa menyetujui; tindakan RTLS ikut disetujui;
  5. Mindik/penyidik mencatat surat (dokumen *Surat permintaan keterangan Ahli*) setelah bahan ditambahkan; BB elektronik sebagai bahan diperiksa ulang hash-nya;
  6–7. Ahli menerima, memeriksa bahan, dijadwalkan, menjawab per pertanyaan, mengunggah **BAP Ahli (PDF)** dengan pernyataan;
  8. BAP menjadi dokumen berkas, **unsur yang ditanyakan otomatis didukung "keterangan Ahli" di matriks**, dan **tindakan RTLS ditutup otomatis** dengan BAP sebagai bukti. Jawaban dapat dijadikan sumber entri kronologis (A-05).
- **A-03 Tenggat per tahap** (terima 3 hari, bahan 17, pemeriksaan 24, BAP 31 — kumulatif sejak surat; `AHLI_HARI_*`), peringatan H-7/H-3/H-1/lewat ke Ahli, pembuat, dan atasan.
- **A-04 / US-05 Portal Ahli** (`/portal-ahli`): Ahli hanya melihat permintaan yang ditujukan kepadanya dan bahan yang dikirim; setiap pembukaan dan unduhan tercatat; unduhan memeriksa hash; akses bahan ditutup setelah BAP selesai. Ahli tidak dapat membuka perkara di luar portal.
- Ahli tanpa akun portal: bahan dikirim manual, penyidik menautkan BAP Ahli yang diunggah di berkas.
- Dasbor: kartu *Permintaan Ahli tertunda* terisi; checklist kelengkapan menandai permintaan yang belum menghasilkan BAP (kuning).

## Otomasi (fase 12)

Semua keluaran otomatis berlabel **saran** / "[Saran sistem]" dan tetap melalui keputusan manusia (persetujuan RTLS, finalisasi resume).

- **K-02 Kontradiksi kronologis:** setiap kali entri disimpan/dihapus, sistem membandingkan entri peristiwa. "Peristiwa yang sama" = berbagi unsur dan pihak, uraian mirip (Jaccard ≥ 0,35), dari dokumen sumber berbeda. Kontradiksi = rentang waktu tidak bersinggungan > 2 jam (6 jam bila salah satu perkiraan) atau tempat berbeda. Hasilnya: kedua entri ditandai *bertentangan*, kontradiksi dicatat, dan **tindakan RTLS klarifikasi** diajukan (menunggu persetujuan). Kontradiksi selesai otomatis bila entri diperbaiki, atau diputuskan penyidik ("sudah diklarifikasi" / "bukan kontradiksi", beralasan). Panel di tab Kronologis.
- **R-01 Saran RTLS** (tab RTLS): dari unsur dengan < 2 alat bukti (jenis tindakan disesuaikan: periksa saksi / minta Ahli / cari bukti lain), kontradiksi tanpa tindakan, dan entri peristiwa tanpa sumber. Unsur yang sudah ditangani tindakan terbuka tidak disarankan lagi. Satu klik "Ajukan".
- **R-06 RTLS massal dari notulen gelar** (`/perkara/<id>/rtls/gelar`): tempel notulen → arahan bernomor/berpoin diuraikan (penanda opsional `PJ: nama`, `tenggat 20/12/2026`, `(7 hari)`) → pratinjau, pilih, atur PJ/tenggat → semua dibuat sekaligus bersumber *arahan gelar*; divalidasi seluruhnya dulu sehingga tidak ada yang tercipta sebagian.
- **B-09 Draf resume** (tab **Resume**): disusun dari data perkara, kronologis naratif, **analisis per unsur** (alat bukti + pendapat Ahli), barang bukti, dan penahanan. Draf otomatis **tidak bisa langsung difinalkan**: penyidik harus menyimpan hasil tinjauan, menghapus penanda draf, dan melengkapi bagian bertanda `[ … ]`. Finalisasi membuat PDF yang masuk berkas bagian 9 (Resume penyidik). Setiap versi disimpan.

## Hak para pihak (fase 13)

Tab **Hak pihak** pada perkara; laporan **Kepatuhan hak** untuk Wassidik/Kasubdit/Direktur. Daftar hak & angka di `data/hukum/hak-pihak.json` dan `src/lib/hak/layanan.ts` bersifat sementara (dikonfirmasi tim hukum).

- **Sesi pemeriksaan** per pihak (jadwal, lokasi, pemeriksa). Pemeriksaan hanya bisa **diselesaikan** bila BAP sesi itu ditautkan dan **pemberitahuan hak (HK-01)** lengkap dengan berita acara yang ditandatangani pihak.
- **HK-02 Advokat:** nama, nomor induk, kehadiran per sesi, atau surat pernyataan menolak didampingi. Menjadwalkan tersangka tanpa advokat → peringatan ke atasan.
- **HK-03 Rekaman:** audio/video (MP4, WebM, M4A, MP3, WAV, OGG; dikenali dari isi) disimpan terenkripsi dengan SHA-256 dan diverifikasi saat diputar; rekaman besar dicatat SHA-256 + lokasi media. Tidak dapat diganti setelah dicatat.
- **HK-04 Juru bahasa / pendamping:** bahasa pihak (bukan Indonesia → wajib juru bahasa), disabilitas (wajib pendamping/penerjemah isyarat).
- **HK-05 Pemberitahuan keluarga** per tahanan (waktu, cara, penerima); > 24 jam tanpa pemberitahuan → merah.
- **HK-06 Penanda rentan manual** (mis. korban perempuan dalam perkara sensitif) → identitas disamarkan di semua tampilan & ekspor, selain anak & korban kekerasan seksual (otomatis).
- **HK-07 LPSK & restitusi** untuk korban/saksi (restitusi hanya korban).
- **HK-08 Anak berkonflik dengan hukum:** pemeriksaan wajib didampingi Bapas & orang tua; **diversi** otomatis dinilai wajib bila ancaman maksimum pasal < 7 tahun dan bukan pengulangan; dimulai ≤ 7 hari dan selesai ≤ 30 hari (merah di checklist bila belum).
- Temuan tiap pemeriksaan (tanpa advokat, tanpa rekaman, pendamping kurang) dikirim ke atasan & Wassidik saat sesi selesai dan tampil di checklist kelengkapan (kuning).
- **US-08 Laporan kepatuhan** (`/laporan/kepatuhan`, CSV): per room dan per bulan — pemeriksaan selesai, tanpa advokat, tanpa rekaman, pendamping/juru bahasa kurang, pemberitahuan keluarga bermasalah, beserta rinciannya. Wassidik melihat semua room; Kasubdit/Direktur room sendiri.

## Penutupan perkara, lintas room, laporan, kanal, luring (fase 14)

- **Keadilan restoratif (B-10 + alur):** penanda *memenuhi syarat RJ (saran)* dari pasal, ancaman, UU yang dikecualikan, dan status residivis (`data/hukum/syarat-rj.json`). Usulan RJ wajib pemohon, pertemuan perdamaian, kesepakatan & bukti pemenuhan kewajiban, dan notulen gelar khusus; Kanit memverifikasi pemenuhan; keputusan akhir Kasubdit/Direktur → status **Selesai — RJ**.
- **SP3:** alasan dari daftar baku (tidak cukup bukti / bukan tindak pidana / demi hukum + rinciannya), wajib tertaut notulen gelar; persetujuan Kanit → Kasubdit/Direktur (unit tanpa Kanit: dua atasan berbeda). Tersangka yang masih ditahan menghalangi penutupan. Setelah final, **pemberitahuan** kepada Penuntut Umum, pelapor, dan tersangka dibuat otomatis (surat PDF dari templat) dan pengirimannya dilacak.
- **Praperadilan:** permohonan (objek, pemohon, nomor PN, kuasa hukum Polri, jadwal sidang); **paket jawaban PDF** disusun otomatis (kronologis penanganan, bukti pemenuhan hak per pemeriksaan, dan dokumen dasar sesuai objek) dengan tanda air; putusan dikabulkan → **tindakan RTLS pemulihan** (dan SP3 dibuka kembali; riwayat tetap tersimpan).
- **RM-04 room pendukung** (`/pendukung`): anggota room pendukung hasil analisis penempatan melihat perkara secara terbatas (LP, kronologis, BAP, barang bukti), hanya baca, setiap akses tercatat.
- **RM-05 pelimpahan antar-room** (tab Penutupan → Kasubdit/Direktur asal; mis. Polda → Bareskrim): berlaku setelah **diterima Kasubdit/Direktur room tujuan** di halaman Triase; unit & kesatuan berpindah, seluruh berkas dan riwayat penempatan tetap utuh.
- **Laporan Wassidik** (`/laporan/wassidik`: pelanggaran tenggat RTLS, batas tahanan, pemeriksaan tanpa rekaman, P-19 berulang) dan **kinerja Ahli** (`/laporan/ahli`: waktu respons & penyelesaian per bidang dan instansi). Laporan bulanan kini mengisi kolom SP3 & RJ; dasbor menampilkan kategori *Selesai — RJ* dan *SP3*.
- **Ekspor bertanda air:** PDF berkas dan paket praperadilan diberi tanda air diagonal + baris atas "Diunduh oleh Nama (NRP) waktu — RAHASIA"; laporan dapat diunduh sebagai **Excel** (`/laporan/unduh`) dengan tanda air di baris atas dan header halaman. Unduhan dokumen asli/bukti tidak diberi tanda air agar hash tetap dapat diverifikasi.
- **Notifikasi email dinas & SMS:** setiap notifikasi dalam aplikasi juga diantrekan ke email pengguna; jenis mendesak (tahanan, tenggat, P-19, praperadilan, integritas BB) juga ke nomor ponsel. Diproses pemindai berkala dengan percobaan ulang; tanpa `SMTP_URL`/`SMS_GATEWAY_URL` ditulis ke `storage/outbox/`.
- **Mode luring** (`/luring`, penyidik/Kanit): service worker menyimpan halaman & data perkara; entri kronologis dan file BAP dibuat tanpa koneksi (IndexedDB) lalu **disinkronkan** saat online. Sinkron idempoten (kunci per draf) dan mendeteksi konflik: perkara tidak lagi dapat diubah, entri kemungkinan duplikat (±30 menit, uraian mirip), BAP identik — pengguna memilih *kirim tetap* atau *hapus draf*.

## Integrasi instansi (fase 15)

Satu lapisan integrasi untuk **aplikasi internal, Dukcapil, BSrE, Labfor, PPATK, Kejaksaan, Pengadilan, LPSK, dan Bapas** (`src/lib/integrasi/layanan.ts`; tab **Integrasi** pada perkara; status di `/integrasi`).

- **Mode per instansi** (`INTEGRASI_<INSTANSI>_MODE`): `SIMULASI` (bawaan di luar produksi — balasan tiruan, ditandai jelas di UI), `HTTP` (kontrak REST generik: POST JSON ke `INTEGRASI_<X>_URL/<jenis>`, Bearer token, tanda tangan `HMAC-SHA256(rahasia, waktu + "." + body)`), `NONAKTIF` (bawaan produksi: ditolak dengan pesan "menunggu spesifikasi API & MoU"). **Spesifikasi API instansi belum tersedia** — adapter HTTP perlu disesuaikan per instansi saat MoU/spesifikasi ada.
- **Keluar:** Dukcapil (verifikasi NIK → hasil *cocok / tidak cocok / tidak ditemukan* tersimpan pada pihak), BSrE (TTE atas SHA-256 versi terbaru → memenuhi formil tanda tangan; versi baru mereset), Kejaksaan (SPDP, berkas Tahap I = metadata + SHA-256 PDF yang dikirim, Tahap II), Pengadilan (izin penyitaan/penggeledahan, perpanjangan penahanan), Labfor (permintaan uji), PPATK (hanya perkara dengan indikasi aliran dana), LPSK (rujukan → status perlindungan diajukan), Bapas (litmas anak, data tahanan).
- **Masuk** (`POST /api/integrasi/masuk/<instansi>`): wajib `X-Waktu` (jendela 5 menit) dan `X-Tanda-Tangan` HMAC; jenis yang dikenal saja (mis. Kejaksaan P-19/P-21, hasil Labfor/PPATK/Litmas, penetapan & putusan pengadilan). Pesan sah **ditahan** dan petugas diberi notifikasi; perkara baru berubah saat petugas menekan **Terapkan** (lampiran masuk berkas dengan jenis yang sesuai; P-19/P-21 dicatat lewat alur yang sama dengan input manual, P-19 → RTLS per petunjuk) atau **Abaikan** (beralasan).
- **Log pertukaran data** (`PesanIntegrasi`) mencatat instansi, arah, jenis, mode, status, referensi, dan ringkasan tanpa data sensitif (NIK disamarkan). Setiap kirim/terima/terapkan/abaikan juga tercatat di log audit.
- Mode SIMULASI menyediakan tombol *Simulasikan balasan* (Labfor, PPATK, Kejaksaan, Pengadilan, Bapas) untuk pelatihan dan uji alur masuk.

## Screening BAP otomatis

Penyidik atau Kanit mengunggah BAP di tab **Berkas**. Setelah OCR selesai, teks BAP langsung di-screening terhadap unsur pasal yang diterapkan:
- **Jenis BAP dan terperiksa** dideteksi dari teks, lalu dicocokkan dengan pihak perkara.
- **Unsur yang tampak didukung** ditampilkan beserta kutipan kalimat, nomor halaman, dan kata yang disorot. Tingkatnya kuat, sedang, atau lemah. Kalimat pertanyaan penyidik dan kalimat yang dinegasikan diberi bobot kecil.
- **Dampak ke goal** ditampilkan sebagai unsur terbukti sekarang → sesudah saran diterima, dibandingkan dengan target P-21. Ada juga daftar unsur yang masih kurang bukti, dengan pintasan "Buat tindakan RTLS".
- Hasilnya muncul di halaman dokumen tanpa perlu memuat ulang. Daftar berkas menampilkan penanda "n saran unsur", dan pengunggah menerima notifikasi.

Semua hasil berlabel **saran**:
- **Terima** menautkan BAP ke matriks unsur (B-03) dengan kutipan sebagai keterangan.
- **Tolak** membuat unsur itu tidak diusulkan ulang.
- Mengunggah versi baru menjalankan screening ulang.

**Lapis AI (Claude API).** Lapis ini membaca BAP seperti manusia. Hasilnya:
- penilaian per unsur (mendukung, membantah, atau tidak dibahas) beserta alasan dan kutipan;
- ringkasan keterangan;
- saran pertanyaan pemeriksaan lanjutan untuk unsur yang masih lemah.

Pengaturannya lewat `AI_SCREENING_MODE`:
- `NONAKTIF` (bawaan): tidak ada data yang dikirim ke luar.
- `SIMULASI`: untuk demo dan uji, tanpa memanggil layanan eksternal.
- `AKTIF`: memakai `ANTHROPIC_API_KEY`.

Pengaman yang berlaku:
- **Penyamaran** (`src/lib/otomasi/samaran.ts`): nama pihak, NIK, telepon, email, rekening, alamat, dan TTL diganti token sebelum dikirim, lalu dipulihkan di server. Nominal dan tanggal kejadian tidak disamarkan.
- Teks BAP dikirim sebagai *data*, bukan instruksi.
- **Setiap kutipan AI diverifikasi** harus benar-benar ada di BAP. Kutipan rekaan dibuang dan penilaiannya diturunkan. Nomor halaman dihitung oleh server.
- Log audit `AI_SCREENING` hanya mencatat metadata (model, token, durasi, jumlah data yang disamarkan), tanpa isi BAP.
- Kalau AI gagal, hasil kamus tetap dipakai.
- Keterangan yang *membantah* unsur tidak bisa ditautkan sebagai alat bukti.

Kamus indikator ada di `data/hukum/indikator-unsur.json`. Statusnya data sementara dan perlu ditinjau tim hukum. Kamus ini bisa diubah tanpa mengubah kode. Mesinnya ada di `src/lib/otomasi/screening.ts`.

## Tampilan & tema

- Token desain di `src/app/globals.css`:
  - warna utama `brand-*`;
  - permukaan kartu/isian `permukaan`;
  - kelas komponen `.tombol`, `.tombol-utama`, `.tombol-sekunder`, `.tombol-bahaya`, `.kartu`.
- Komponen bersama ada di `src/components/Ui.tsx` dan `FormAksi.tsx`. Menu samping ada di `Navigasi.tsx`.
- **Mode gelap:**
  - Mengikuti pengaturan sistem secara bawaan. Tombol di header (dan di halaman login) mengganti tema: Sistem → Terang → Gelap. Pilihan disimpan di browser.
  - Bekerja dengan memetakan ulang variabel palet Tailwind di `src/app/tema-gelap.css`. Halaman tidak perlu kelas `dark:`.
  - Berkas itu **dihasilkan** oleh `node scripts/buat-tema-gelap.mjs`. Jalankan ulang setelah mengubah warna `brand-*` atau memperbarui Tailwind.
- Elemen yang harus tetap memakai palet terang, misalnya label cetak atau panel bergradasi, diberi kelas `skema-asli`.
- Gunakan `bg-permukaan` untuk latar kartu, bukan `bg-white`. `bg-white` tetap putih di mode gelap.

## Pengujian

Uji **tidak pernah menyentuh database pengembangan.** Setiap kali dijalankan, `scripts/uji.mjs` membuat ulang database
`DATABASE_URL_UJI` (namanya wajib berakhiran `_uji`) dan folder `storage-uji/`, lalu menjalankan migrasi dan seed.

```bash
npm run uji          # uji logika (tests/*.ts, berurutan fase1 → fase15)
npm run uji:http     # + build produksi ke .next-uji & uji HTTP (tests/http/*.cjs) di port 3100
```

## Keamanan (fase 0)

- Kata sandi di-hash dengan bcrypt (cost 12). Akun terkunci 15 menit setelah 5 kali gagal login atau gagal kode 2FA.
- 2FA TOTP wajib. Rahasia TOTP dienkripsi AES-256-GCM dengan `KUNCI_ENKRIPSI`.
- Sesi: token acak di cookie httpOnly. Database hanya menyimpan hash SHA-256-nya. Token diganti setelah 2FA. Masa berlaku 8 jam (`SESSION_HOURS`).
- Log audit (`AuditLog`) bersifat append-only: trigger PostgreSQL menolak UPDATE, DELETE, dan TRUNCATE.
- Setiap halaman memanggil `bukaHalaman()`, yang memeriksa sesi dan peran serta mencatat `LIHAT_HALAMAN`. Setiap Server Action memanggil `wajibLogin()` dan `catatAudit()`.

## Struktur

```
prisma/schema.prisma        Pengguna, Sesi, AuditLog, Room, KonfigurasiJenisRoom, Perkara (minimal), FormatNomorSurat
prisma/migrations/          termasuk trigger append-only AuditLog
prisma/seed.ts              data contoh (prisma/contoh-perkara.ts: perkara fiktif)
src/lib/sesi.ts             sesi, bukaHalaman(), wajibLogin()
src/lib/audit.ts            catatAudit()
src/lib/totp.ts, enkripsi.ts
src/lib/peran.ts            label peran & daftar peran per menu
src/lib/akses.ts            cakupan room per peran (RM-02), konfigurasi warisan (RM-03)
src/lib/matriks-akses.ts    matriks hak akses PRD
src/lib/organisasi/         sinkronisasi struktur & personel, peran dari jabatan
src/lib/penomoran.ts        format & penghitung nomor surat
src/lib/hukum/              versi berlaku, teks ancaman, pemuat data awal
src/lib/penempatan/         skor.ts (penilaian murni) & tempatkan.ts (room, unit, triase, pelimpahan)
src/lib/perkara/            simpan.ts (validasi + peralihan), pasal-dto.ts, isian.ts, tampil.ts (penyamaran)
src/lib/nik.ts              validasi, enkripsi, turunan tanggal lahir
src/lib/penyimpanan.ts      penyimpanan file terenkripsi + pemeriksaan integritas
src/lib/dokumen/            deteksi jenis, OCR, ekstraksi tanggal/nomor, layanan unggah/versi/hapus
src/lib/kronologis/         entri, keyakinan, tempus dari kronologis, entri otomatis, ekspor
data/organisasi/            data contoh struktur, personel, konfigurasi
data/hukum/                 data awal UU, pasal, pemetaan, kategori denda, aturan penempatan
data/berkas/                jenis dokumen per bagian berkas + templat entri penanganan
data/ocr/                   data bahasa OCR (diunduh, tidak di-commit)
scripts/, tests/            skrip sinkron & uji
src/app/login/              login → verifikasi / aktivasi 2FA
src/app/(app)/              halaman setelah login (beranda, perkara, triase, room, aturan, penomoran, audit, akun)
```
