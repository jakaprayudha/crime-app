# PRD — Sistem Manajemen Berkas Perkara (KUHP & KUHAP Baru)

1 Desember 2026

## Ringkasan & latar belakang

Produk ini adalah sistem digital untuk menyusun, memantau, dan menyerahkan **berkas perkara** pidana yang sudah sesuai dengan **KUHP baru (UU No. 1 Tahun 2023)** dan **KUHAP baru**, keduanya berlaku sejak 2 Januari 2026. Sistem menggabungkan empat hal yang hari ini tersebar di kertas, Excel, dan grup chat: berkas perkara, kronologis, Rencana Tindak Lanjut Sidik (RTLS), serta pengelolaan keterangan Ahli.

Masalah saat ini:

- **Pasal salah atau usang.** Penyidik masih menulis pasal KUHP lama (mis. Pasal 362) padahal sejak 2 Januari 2026 rujukannya pasal KUHP baru (Pasal 476), dan aturan peralihan (asas yang paling menguntungkan) harus diterapkan pada perkara lintas masa.
- **Berkas bolak-balik (P-19).** Petunjuk Jaksa sering soal kelengkapan formil dan materiil yang sebenarnya bisa dicek sebelum berkas dikirim.
- **Kronologis tidak konsisten.** Uraian kejadian di laporan polisi, BAP saksi, dan resume berbeda versi, sehingga sulit dipertanggungjawabkan di persidangan.
- **RTLS tidak terlacak.** Target tindak lanjut (periksa saksi, sita barang bukti, minta Ahli) tidak punya tenggat dan penanggung jawab yang jelas, sehingga melewati batas waktu penanganan.
- **Ahli lambat dan tidak terdokumentasi.** Permintaan keterangan Ahli (forensik, ITE, keuangan, bahasa, dsb.) dikirim manual, statusnya tidak terpantau, dan pertanyaan kepada Ahli sering tidak terkait unsur pasal.

## Tujuan, non-tujuan, dan pengguna

**Tujuan**

1. Setiap berkas perkara memakai pasal KUHP/KUHAP baru yang benar, dengan aturan peralihan diterapkan otomatis untuk tindak pidana sebelum 2 Januari 2026.
2. Menurunkan berkas yang dikembalikan Jaksa (P-19) lewat pengecekan kelengkapan sebelum pelimpahan.
3. Satu kronologis tunggal yang menjadi sumber kebenaran bagi laporan polisi, BAP, dan resume.
4. Setiap RTLS punya target, tenggat, penanggung jawab, dan status yang bisa dipantau atasan.
5. Permintaan keterangan Ahli berjalan terstruktur: alasan, pertanyaan yang terkait unsur pasal, tenggat, dan BAP Ahli tersimpan di berkas.

**Non-tujuan (fase 1)**

- Bukan sistem persidangan atau e-Court pengadilan.
- Tidak menggantikan keputusan hukum penyidik atau Jaksa; sistem memberi saran, manusia memutuskan.
- Integrasi langsung ke sistem Kejaksaan dan pengadilan menyusul di fase 3.

**Pengguna**

| Peran | Kebutuhan utama |
| --- | --- |
| Penyidik / Penyidik Pembantu | Menyusun berkas, kronologis, RTLS, meminta Ahli |
| Kanit / Kasubdit (atasan penyidik) | Menyetujui RTLS, memantau tenggat, gelar perkara |
| Pengawas Penyidikan (Wassidik) | Audit kepatuhan prosedur dan batas waktu |
| Ahli (eksternal) | Menerima permintaan, memberi keterangan, menandatangani BAP Ahli |
| Jaksa Penuntut Umum (fase 3) | Menerima berkas, memberi petunjuk P-19 / menyatakan P-21 |
| Admin / Mindik | Penomoran, pengiriman surat, arsip |

## Room per direktorat dan subdit

Setiap direktorat punya **room** sendiri, dengan room subdit dan unit di dalamnya; perkara hanya terlihat oleh anggota room pemiliknya. Setiap room membawa konfigurasinya sendiri: dasar hukum khusus, template berkas, jenis Ahli default, dan checklist kelengkapan. Contoh di bawah memakai struktur direktorat Bareskrim; struktur yang sama berlaku untuk Polda (Ditreskrimum, Ditreskrimsus dengan Subdit Siber/Tipikor, Ditresnarkoba).

**Room ditentukan otomatis, bukan diinput.** Tidak ada menu untuk membuat room atau memilih room secara terpisah. Penyidik cukup mengisi data perkara; sistem menganalisis data itu lalu menempatkan perkara ke room yang sesuai. Struktur room dibentuk dari data struktur organisasi, dan anggota room ditempatkan dari data personel (satuan dan jabatan).

**Data yang dianalisis untuk penempatan perkara**

| Sinyal | Contoh penempatan |
| --- | --- |
| Pasal dan UU yang dipilih | UU ITE → Tipidsiber; UU Tipikor → Tipidkor; UU Narkotika → Tipidnarkoba; UU TPKS / SPPA → PPA-PPO |
| Jenis tindak pidana dan modus di uraian LP | "transfer lewat aplikasi", "akun palsu" → Tipidsiber; "pembunuhan", "pencurian" → Tipidum |
| Bukti dan sarana | Ada bukti elektronik sebagai sarana utama → Tipidsiber |
| Pihak | Korban atau pelaku anak, korban kekerasan seksual → PPA-PPO; tersangka penyelenggara negara → Tipidkor |
| Nilai kerugian dan aliran dana | Aliran dana lintas rekening / indikasi pencucian uang → Tipideksus sebagai room pendukung |
| Kesatuan penerima LP dan locus delicti | Menentukan Polda atau Bareskrim, serta wilayahnya |

Hasil analisis berupa room utama, room pendukung (bila ada), dan skor keyakinan. Unit di dalam subdit dipilih otomatis berdasarkan aturan subdit dan beban kerja unit.

*[Diagram: struktur room · direktorat, subdit, unit, perkara — lihat versi PDF/Word]*

Room subdit dan unit mewarisi konfigurasi direktoratnya; hak akses bertambah luas di setiap tingkat ke atas.

**Konfigurasi per room (contoh awal, diverifikasi tiap direktorat)**

| Room | Lingkup perkara | Dasar hukum khusus (selain KUHP baru) | Ahli default | Template khusus |
| --- | --- | --- | --- | --- |
| Dit Tipidsiber | Akses ilegal, penipuan daring, pencemaran nama baik daring, judi daring | UU ITE (UU 11/2008 jo. UU 1/2024) | Forensik digital, ITE, bahasa | Bukti elektronik: hash, log, akuisisi perangkat |
| Dit Tipidkor | Korupsi, suap, gratifikasi | UU Tipikor (UU 31/1999 jo. UU 20/2001); pasal korupsi di KUHP baru | Auditor / akuntan forensik (BPK, BPKP), hukum administrasi negara | Perhitungan kerugian negara, koordinasi dengan KPK dan Kejaksaan |
| Dit Tipidum | Pembunuhan, penganiayaan, pencurian, penipuan konvensional | KUHP baru | Kedokteran forensik, laboratorium forensik | Visum, olah TKP |
| Dit Tipideksus | Perbankan, pasar modal, TPPU, perlindungan konsumen | UU TPPU (UU 8/2010), UU Perbankan, UU P2SK | Akuntan forensik, perbankan, PPATK | Penelusuran aset, pemblokiran rekening |
| Dit Tipidnarkoba | Narkotika, psikotropika | UU Narkotika (UU 35/2009) | Labfor kimia, dokter / psikiater | Uji laboratorium, asesmen terpadu |
| Dit Tipidter | Lingkungan, kehutanan, pertambangan, perikanan | UU PPLH (UU 32/2009), UU Minerba, UU Kehutanan | Ahli lingkungan, kehutanan, pertambangan | Pengambilan sampel, pengukuran lokasi |
| Dit Tipid PPA-PPO | Kekerasan seksual, perdagangan orang, perkara anak | UU TPKS (UU 12/2022), UU PTPPO (UU 21/2007), UU SPPA (UU 11/2012) | Psikolog, psikiater, dokter forensik | Pendampingan korban, perlindungan identitas, batas waktu SPPA |

**Kebutuhan fungsional room**

- **RM-01** Room bertingkat: Direktorat → Subdit → Unit, dibentuk otomatis dari data struktur organisasi; setiap perkara dimiliki tepat satu unit. Tidak ada menu pembuatan room.
- **RM-02** Hak akses: penyidik hanya melihat perkara di unitnya; Kanit melihat semua perkara di unitnya; Kasubdit melihat semua unit di subditnya; Direktur melihat seluruh room direktorat; Wassidik melihat lintas room (hanya baca). Keanggotaan room diturunkan otomatis dari data personel.
- **RM-03** Konfigurasi per room (template berkas, pasal favorit, template pertanyaan Ahli, checklist kelengkapan, tenggat standar RTLS) melekat otomatis pada room berdasarkan direktoratnya, diambil dari basis data aturan.
- **RM-04** Perkara lintas room (mis. penipuan daring + TPPU): sistem otomatis menetapkan satu room utama + room pendukung dari hasil analisis data, dengan akses terbatas pada bagian berkas tertentu, tercatat di log audit.
- **RM-05** Pelimpahan perkara antar-room (mis. Tipidum ke Tipidsiber, atau Polda ke Bareskrim) dengan riwayat dan dokumen tetap utuh.
- **RM-06** Dasbor per room: perkara aktif, % RTLS tepat waktu, rata-rata P-19 per berkas, permintaan Ahli tertunda, perkara mendekati batas penahanan.
- **RM-07** Direktori Ahli dipakai bersama lintas room, dengan daftar Ahli favorit per room.
- **RM-08** Mindik direktorat mengelola penomoran surat; template dan aturan room dikelola di basis data aturan, bukan lewat menu room.
- **RM-09** Penempatan otomatis: setiap kali data perkara dibuat atau berubah (pasal, uraian, pihak, bukti, kerugian, locus), sistem menghitung ulang room utama, room pendukung, dan skor keyakinan. Alasan penempatan (sinyal yang cocok) ditampilkan dan dicatat.
- **RM-10** Penempatan ulang otomatis: bila hasil analisis berubah setelah perkara berjalan (mis. pasal berubah dari penipuan biasa ke penipuan daring), sistem mengusulkan pelimpahan sesuai RM-05; pelimpahan berlaku setelah dikonfirmasi atasan, agar perkara tidak berpindah-pindah tanpa kendali.
- **RM-11** Skor keyakinan rendah atau sinyal bertentangan: perkara masuk antrean triase di tingkat direktorat/satuan penerima LP, lalu dikonfirmasi Kasubdit atau Direktur. Konfirmasi ini memilih dari usulan sistem, bukan input room bebas.
- **RM-12** Aturan penempatan (pemetaan pasal/UU, kata kunci modus, ambang skor) disimpan di basis data aturan, bisa diperbarui tanpa rilis aplikasi, dengan versi dan tanggal berlaku.

## Dasar hukum & aturan peralihan

Sistem wajib memuat basis data pasal KUHP baru dan KUHAP baru yang dikelola tim hukum, bukan di-hardcode. Semua nomor pasal di bawah ini disusun dari ingatan dan **wajib diverifikasi tim hukum** sebelum dipakai sebagai data produksi.

**Rujukan utama**

- **KUHP baru** — UU No. 1 Tahun 2023 tentang Kitab Undang-Undang Hukum Pidana, berlaku 2 Januari 2026.
- **KUHAP baru** — UU Hukum Acara Pidana yang disahkan DPR November 2025 dan berlaku bersamaan dengan KUHP baru (nomor UU dan pasal acara dikonfirmasi tim hukum).
- Peraturan pelaksana dan aturan internal penyidikan (Perkap/Perpol manajemen penyidikan) yang berlaku.

**Aturan yang harus dijalankan sistem**

- **Peralihan (tempus delicti).** Jika tindak pidana terjadi sebelum 2 Januari 2026 dan perkaranya diproses sesudahnya, sistem menampilkan pasal lama dan pasal baru berdampingan, lalu meminta penyidik mencatat alasan pemilihan berdasarkan asas aturan yang paling menguntungkan tersangka (Pasal 3 KUHP baru).
- **Pidana denda berkategori.** Ancaman denda di KUHP baru memakai kategori I–VIII; sistem menampilkan nominal kategori, bukan angka denda KUHP lama.
- **Jenis pidana baru.** Pidana pengawasan dan kerja sosial ditampilkan sebagai kemungkinan tuntutan untuk pasal yang memenuhi syarat.
- **Korporasi sebagai subjek.** Formulir tersangka mendukung subjek korporasi beserta pengurus/pengendali.
- **Keadilan restoratif.** Penanda perkara yang memenuhi syarat penyelesaian di luar pengadilan, dengan alur dokumentasi tersendiri.
- **Alat bukti dan upaya paksa menurut KUHAP baru.** Daftar alat bukti (termasuk bukti elektronik dan keterangan Ahli), syarat penangkapan, penahanan, penyitaan, dan batas waktu diambil dari basis data aturan acara.

**Contoh pemetaan pasal lama → baru (untuk diverifikasi)**

| Tindak pidana | KUHP lama | KUHP baru (UU 1/2023) |
| --- | --- | --- |
| Pembunuhan | Pasal 338 | Pasal 458 |
| Pembunuhan berencana | Pasal 340 | Pasal 459 |
| Penganiayaan | Pasal 351 | Pasal 466 |
| Pencurian | Pasal 362 | Pasal 476 |
| Pencurian dengan pemberatan | Pasal 363 | Pasal 477 |
| Pemerasan | Pasal 368 | Pasal 482 |
| Penggelapan | Pasal 372 | Pasal 486 |
| Penipuan | Pasal 378 | Pasal 492 |
| Penadahan | Pasal 480 | Pasal 591 |

## Fitur 1 — Berkas perkara digital

Berkas perkara adalah wadah utama; kronologis, RTLS, dan keterangan Ahli semuanya melekat pada satu berkas.

**Struktur berkas (template default, bisa diatur admin)**

1. Sampul dan daftar isi otomatis
2. Laporan polisi / dasar penyidikan
3. Surat perintah penyidikan dan SPDP (bukti pengiriman ke Jaksa)
4. Kronologis perkara (dari Fitur 2)
5. BAP saksi, BAP Ahli, BAP tersangka
6. Upaya paksa: penangkapan, penahanan, penggeledahan, penyitaan (surat + berita acara)
7. Daftar barang bukti dan bukti elektronik (hash file, rantai penguasaan)
8. Hasil gelar perkara
9. Resume penyidik (analisis yuridis per unsur pasal)
10. Riwayat P-19 dan pemenuhan petunjuk Jaksa

**Kebutuhan fungsional**

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| B-01 | Pilih pasal dari basis data KUHP baru; sistem menampilkan unsur-unsur pasal dan ancaman pidana | Wajib |
| B-02 | Jika tempus delicti sebelum 2 Jan 2026, tampilkan pasal lama dan baru berdampingan + kolom alasan pilihan | Wajib |
| B-03 | Matriks unsur × alat bukti: setiap unsur pasal harus ditautkan minimal ke dua alat bukti sebelum berkas bisa dilimpahkan | Wajib |
| B-04 | Checklist kelengkapan formil (tanda tangan, cap, tanggal, nomor surat) dengan status merah/kuning/hijau | Wajib |
| B-05 | Pengingat batas waktu penahanan dan perpanjangan sesuai KUHAP baru | Wajib |
| B-06 | Unggah dokumen + OCR, dengan versi dan jejak audit siapa mengubah apa | Wajib |
| B-07 | Ekspor berkas ke PDF berurutan sesuai template, dengan penomoran halaman | Wajib |
| B-08 | Pencatatan P-19: setiap petunjuk Jaksa menjadi item RTLS yang wajib ditutup | Wajib |
| B-09 | Draf resume otomatis dari matriks unsur (diedit penyidik sebelum final) | Sebaiknya |
| B-10 | Penanda perkara yang memenuhi syarat keadilan restoratif | Sebaiknya |

## Fitur 2 — Kronologis perkara

Kronologis dibagi dua jalur yang tampil dalam satu timeline: **kronologis peristiwa** (apa yang terjadi: siapa, kapan, di mana, berbuat apa) dan **kronologis penanganan** (apa yang dilakukan penyidik: laporan, pemeriksaan, upaya paksa, gelar, pelimpahan).

**Struktur satu entri kronologis**

| Kolom | Isi | Wajib |
| --- | --- | --- |
| Waktu | Tanggal + jam (atau rentang jika tidak pasti, ditandai "perkiraan") | Ya |
| Tempat | Alamat / koordinat locus delicti | Ya |
| Pelaku / pihak | Tautan ke data tersangka, korban, saksi | Ya |
| Perbuatan | Uraian singkat dengan kata kerja aktif | Ya |
| Unsur pasal terkait | Unsur yang dibuktikan oleh peristiwa ini | Ya |
| Sumber | BAP / dokumen / bukti elektronik yang mendukung, dengan halaman | Ya |
| Tingkat keyakinan | Dikonfirmasi ≥ 2 sumber / 1 sumber / bertentangan | Ya |

**Kebutuhan fungsional**

- **K-01** Entri kronologis hanya sah bila punya minimal satu sumber; entri tanpa sumber ditandai "belum didukung bukti".
- **K-02** Deteksi kontradiksi: jika dua BAP memberi waktu atau tempat berbeda untuk peristiwa yang sama, sistem menandai dan membuat item RTLS "klarifikasi".
- **K-03** Tempus delicti dari kronologis otomatis menentukan rezim KUHP (lama/baru) di Fitur 1.
- **K-04** Ekspor kronologis ke format naratif untuk resume dan ke tabel untuk lampiran berkas.
- **K-05** Tampilan timeline visual yang bisa difilter per pihak, per unsur pasal, dan per jalur (peristiwa/penanganan).
- **K-06** Kronologis penanganan terisi otomatis dari dokumen yang diunggah (tanggal surat perintah, BAP, berita acara).

## Fitur 3 — Goals RTLS (Rencana Tindak Lanjut Sidik)

RTLS mengubah "apa yang masih kurang" di berkas menjadi daftar target yang punya penanggung jawab, tenggat, dan bukti selesai. Goal akhir setiap perkara: **berkas dinyatakan lengkap (P-21) dalam batas waktu penanganan**, tanpa melanggar batas waktu penahanan.

**Hierarki goal**

1. **Goal perkara** — mis. "P-21 sebelum 15 Februari 2027".
2. **Goal per unsur pasal** — setiap unsur di matriks B-03 terbukti dengan ≥ 2 alat bukti.
3. **Tindakan RTLS** — langkah konkret: periksa saksi X, sita ponsel Y, minta keterangan Ahli forensik digital, gelar perkara, penuhi petunjuk P-19 nomor 3.

**Atribut setiap tindakan RTLS**

| Atribut | Contoh |
| --- | --- |
| Tindakan | Periksa saksi Budi sebagai saksi fakta transfer dana |
| Unsur yang ditargetkan | "dengan maksud menguntungkan diri sendiri" (Pasal 492) |
| Sumber kebutuhan | Kekosongan di matriks unsur / kontradiksi kronologis / petunjuk P-19 / arahan gelar |
| Penanggung jawab | Nama penyidik |
| Tenggat | Tanggal, dihitung mundur dari goal perkara dan batas penahanan |
| Status | Belum mulai / Berjalan / Selesai / Terhambat |
| Bukti selesai | Dokumen yang diunggah (BAP, berita acara, BAP Ahli) |

**Kebutuhan fungsional**

- **R-01** Sistem menyarankan tindakan RTLS otomatis dari unsur pasal yang belum didukung bukti, kontradiksi kronologis, dan petunjuk P-19.
- **R-02** RTLS disetujui atasan penyidik; perubahan tenggat butuh alasan dan tercatat.
- **R-03** Tindakan hanya bisa "Selesai" bila dokumen bukti diunggah dan ditautkan.
- **R-04** Peringatan H-7, H-3, H-1 sebelum tenggat dan sebelum habis masa penahanan.
- **R-05** Dasbor atasan: progres per perkara (% unsur terbukti, % RTLS selesai), perkara berisiko lewat tenggat.
- **R-06** RTLS hasil gelar perkara bisa dibuat massal dari notulen gelar.

## Fitur 4 — Ahli: apa, kapan, dan bagaimana

Keterangan Ahli adalah alat bukti yang menjelaskan hal yang butuh keahlian khusus agar unsur pasal menjadi terang. Sistem memastikan setiap permintaan Ahli punya alasan yang terkait unsur pasal, pertanyaan yang tepat, dan hasil yang tersimpan sebagai BAP Ahli di berkas.

**Apa — jenis Ahli yang umum dibutuhkan**

| Jenis Ahli | Dipakai untuk | Contoh perkara |
| --- | --- | --- |
| Kedokteran forensik | Sebab kematian, luka, visum | Pembunuhan, penganiayaan |
| Forensik digital / ITE | Keaslian bukti elektronik, jejak digital | Penipuan daring, pencemaran nama baik |
| Hukum pidana | Penafsiran unsur pasal, peralihan KUHP lama–baru | Perkara dengan tempus delicti lintas 2 Januari 2026 |
| Keuangan / akuntan forensik | Aliran dana, kerugian | Penggelapan, korupsi, pencucian uang |
| Bahasa | Makna ujaran atau tulisan | Penghinaan, ujaran kebencian |
| Psikologi / psikiatri | Kondisi kejiwaan, kemampuan bertanggung jawab | Kekerasan seksual, pelaku dengan gangguan jiwa |
| Laboratorium forensik (kimia, balistik, DNA) | Identifikasi zat, senjata, identitas | Narkotika, senjata api |

**Kapan — pemicu permintaan Ahli**

- Unsur pasal di matriks B-03 hanya bisa dibuktikan dengan keahlian khusus (sistem memberi saran per pasal).
- Ada bukti elektronik yang keasliannya perlu dipastikan.
- Kronologis bertentangan pada fakta teknis (waktu kematian, waktu transaksi).
- Petunjuk P-19 dari Jaksa meminta keterangan Ahli.
- Arahan gelar perkara.

**Bagaimana — alur permintaan sampai BAP Ahli**

1. **Identifikasi kebutuhan.** Penyidik membuat item RTLS "Minta keterangan Ahli" dan menautkannya ke unsur pasal yang ingin dibuktikan.
2. **Pilih Ahli.** Dari direktori Ahli (nama, bidang, instansi, sertifikasi, riwayat perkara, konflik kepentingan). Sistem memeriksa konflik kepentingan dengan para pihak.
3. **Susun daftar pertanyaan.** Template per bidang; setiap pertanyaan ditautkan ke unsur pasal. Pertanyaan yang tidak terkait unsur diberi peringatan.
4. **Persetujuan atasan** atas permintaan dan anggaran (jika ada biaya Ahli).
5. **Kirim surat permintaan** beserta bahan yang perlu diperiksa (dokumen, barang bukti, salinan forensik dengan hash), tercatat dalam rantai penguasaan barang bukti.
6. **Ahli memeriksa dan dijadwalkan diperiksa.** Ahli menerima akses portal terbatas: hanya bahan perkara yang dikirim kepadanya.
7. **BAP Ahli / laporan ahli** diunggah, ditandatangani elektronik, dan setiap jawaban ditautkan kembali ke unsur pasal di matriks.
8. **Tutup RTLS.** Item RTLS selesai otomatis bila BAP Ahli sudah tertaut ke unsur; kronologis diperbarui jika keterangan Ahli mengubah fakta (mis. perkiraan waktu kematian).

**Kebutuhan fungsional**

- **A-01** Direktori Ahli dengan bidang, kredensial, dan masa berlaku sertifikasi.
- **A-02** Template pertanyaan per bidang Ahli, terhubung ke unsur pasal KUHP baru.
- **A-03** Pelacakan status: Diminta → Diterima Ahli → Pemeriksaan bahan → Pemeriksaan Ahli → BAP selesai, dengan tenggat per tahap.
- **A-04** Portal Ahli dengan akses terbatas per perkara, tercatat di log audit.
- **A-05** Tautan jawaban Ahli ke unsur pasal dan entri kronologis.

## Fitur 5 — Barang bukti, rantai penguasaan, dan tahanan

Setiap barang bukti dan setiap tahanan punya riwayat yang tidak terputus sejak disita atau ditahan sampai diserahkan ke Jaksa pada Tahap II.

**Barang bukti**

- **BB-01** Registrasi barang bukti: jenis, jumlah, ciri, foto, lokasi simpan, nomor label/QR, tautan ke berita acara penyitaan dan izin/persetujuan pengadilan.
- **BB-02** Rantai penguasaan: setiap perpindahan (gudang → Labfor → Ahli → gudang) dicatat dengan waktu, pengirim, penerima, dan tanda tangan; pindai QR saat serah terima.
- **BB-03** Bukti elektronik: salinan forensik dengan nilai hash; sistem memeriksa ulang hash setiap kali file dibuka atau dikirim ke Ahli.
- **BB-04** Status barang bukti: disita, diperiksa Labfor/Ahli, dititipkan, dikembalikan, dimusnahkan, diserahkan Tahap II, masing-masing dengan dokumen dasar.
- **BB-05** Peringatan barang bukti yang mudah rusak atau berbahaya (narkotika, bahan kimia) untuk penanganan khusus.

**Tahanan**

- **TH-01** Pencatatan penangkapan dan penahanan: dasar surat, jenis tahanan, lokasi, tanggal mulai.
- **TH-02** Penghitung masa tahanan dan perpanjangan sesuai batas waktu KUHAP baru (angka dikonfirmasi tim hukum), dengan peringatan H-7, H-3, H-1.
- **TH-03** Pengajuan perpanjangan ke Jaksa atau pengadilan dibuat dari template dan statusnya dilacak.
- **TH-04** Pembebasan demi hukum ditandai otomatis bila masa tahanan habis tanpa perpanjangan; tidak bisa diabaikan tanpa persetujuan atasan.

## Fitur 6 — Hak tersangka, saksi, dan korban

KUHAP baru memperkuat hak para pihak selama penyidikan; sistem membuat pemenuhan hak itu terdokumentasi sehingga berkas tidak gugur di praperadilan atau persidangan. Rincian pasal dikonfirmasi tim hukum.

| ID | Kebutuhan | Pihak |
| --- | --- | --- |
| HK-01 | Checklist pemberitahuan hak sebelum pemeriksaan, ditandatangani pihak yang diperiksa | Tersangka, saksi |
| HK-02 | Pencatatan pendampingan advokat: nama, nomor induk, kehadiran per sesi; peringatan bila pemeriksaan tersangka dijadwalkan tanpa advokat | Tersangka |
| HK-03 | Unggah rekaman audio-video pemeriksaan, tertaut ke BAP sesi yang sama, dengan hash | Tersangka, saksi |
| HK-04 | Permintaan juru bahasa / penerjemah isyarat dan pendamping disabilitas | Semua pihak |
| HK-05 | Pemberitahuan penangkapan/penahanan ke keluarga tercatat waktu dan caranya | Tersangka |
| HK-06 | Penanda korban rentan (anak, perempuan, kekerasan seksual): identitas disamarkan di semua tampilan dan ekspor | Korban, saksi anak |
| HK-07 | Rujukan perlindungan ke LPSK dan pencatatan hak restitusi korban | Korban, saksi |
| HK-08 | Pendampingan Bapas dan orang tua untuk anak berkonflik dengan hukum, termasuk kewajiban upaya diversi | Anak |

## Fitur 7 — Keadilan restoratif, SP3, dan praperadilan

Tidak semua perkara berakhir di P-21; sistem harus menutup perkara lewat jalur lain dengan dokumen yang sama lengkapnya.

**Keadilan restoratif (RJ)**

1. Sistem menandai perkara yang memenuhi syarat RJ berdasarkan pasal, ancaman pidana, dan status residivis (syarat dari basis data aturan).
2. Penyidik mencatat permohonan, para pihak, dan tokoh yang hadir dalam pertemuan perdamaian.
3. Kesepakatan perdamaian dan pemenuhan kewajiban (ganti rugi, permintaan maaf) diunggah dan diverifikasi.
4. Gelar perkara khusus RJ; keputusan dan dasar hukumnya tersimpan.
5. Perkara ditutup dengan status "Selesai — RJ" dan tetap bisa diaudit.

**SP3 (penghentian penyidikan)**

- Alasan penghentian dipilih dari daftar baku (tidak cukup bukti, bukan tindak pidana, demi hukum) dan wajib tertaut ke hasil gelar perkara.
- Pemberitahuan SP3 ke Jaksa, pelapor, dan tersangka dibuat otomatis dan pengirimannya dilacak.

**Praperadilan**

- Pencatatan permohonan praperadilan: objek (penangkapan, penahanan, penyitaan, penetapan tersangka, SP3), jadwal sidang, kuasa hukum Polri.
- Sistem menyusun paket jawaban dari berkas: surat perintah, berita acara, bukti pemenuhan hak (Fitur 6), dan kronologis penanganan.
- Putusan praperadilan dicatat; jika dikabulkan, sistem membuat item RTLS pemulihan (mis. pembebasan, pengembalian barang sitaan).

## Alur kerja end-to-end

*[Diagram: alur kerja berkas perkara · 2 titik keputusan, 2 putaran ulang — lihat versi PDF/Word]*

Kronologis menentukan pasal, pasal menentukan unsur, unsur yang belum terbukti menjadi RTLS (termasuk permintaan Ahli); berkas baru dikirim ke Jaksa setelah semua unsur terbukti, dan setiap P-19 kembali menjadi RTLS.

## Integrasi sistem eksternal

Integrasi mengurangi input ulang dan surat fisik; semuanya lewat API dengan perjanjian kerja sama dan log pertukaran data.

| Sistem / instansi | Data yang dipertukarkan | Arah | Fase |
| --- | --- | --- | --- |
| Aplikasi penyidikan internal yang sudah ada | Laporan polisi, nomor perkara, data personel | Masuk | 1 |
| Dukcapil | Verifikasi NIK dan identitas tersangka, saksi, korban | Masuk | 1 |
| BSrE (BSSN) | Tanda tangan elektronik tersertifikasi untuk surat dan BAP | Dua arah | 2 |
| Labfor | Permintaan uji dan hasil pemeriksaan laboratorium | Dua arah | 2 |
| PPATK | Permintaan dan hasil analisis transaksi keuangan (room Eksus, Tipikor) | Dua arah | 2 |
| Kejaksaan | SPDP, pengiriman berkas Tahap I, P-19, P-21, Tahap II | Dua arah | 3 |
| Pengadilan | Izin/persetujuan penyitaan dan penggeledahan, perpanjangan penahanan, praperadilan | Dua arah | 3 |
| LPSK | Rujukan perlindungan saksi dan korban, restitusi | Keluar | 3 |
| Sistem Pemasyarakatan / Bapas | Data tahanan, penelitian kemasyarakatan untuk anak | Dua arah | 3 |

## Matriks hak akses

Hak akses selalu dibatasi room (lihat bagian Room); tabel ini berlaku di dalam room yang menjadi wewenang peran tersebut. Kode: **U** = buat/ubah, **S** = setujui, **L** = lihat, **—** = tanpa akses.

| Fitur | Penyidik | Kanit | Kasubdit / Direktur | Wassidik | Ahli | Admin / Mindik |
| --- | --- | --- | --- | --- | --- | --- |
| Berkas perkara | U | U, S | L, S | L | — | L (sampul, penomoran) |
| Kronologis | U | U | L | L | L (bagian terkait) | — |
| RTLS | U | U, S | L, S | L | — | — |
| Permintaan Ahli | U | S | S (bila berbiaya) | L | L | U (surat) |
| BAP Ahli | L | L | L | L | U (miliknya) | — |
| Barang bukti | U | S | L | L | L (yang dikirim) | U (gudang) |
| Tahanan | U | S | L | L | — | U |
| SP3 / RJ | U (usulan) | S | S (akhir) | L | — | — |
| Penempatan room (otomatis) | L | L | S (triase & pelimpahan) | L | — | L |
| Aturan penempatan & konfigurasi room | — | — | L | L | — | — (dikelola tim hukum / pengelola aturan) |
| Log audit | — | — | L (room sendiri) | L (semua) | — | — |

## Entitas data, notifikasi, dan laporan

**Entitas data utama**

| Entitas | Atribut kunci | Relasi |
| --- | --- | --- |
| Room | Tingkat (direktorat/subdit/unit), induk, konfigurasi; dibentuk dari struktur organisasi | Punya banyak Perkara dan Anggota (dari data personel) |
| Aturan penempatan | Sinyal (pasal/UU, kata kunci, pihak, bukti, kerugian, locus), room tujuan, bobot, versi | Dipakai untuk menghitung Penempatan |
| Penempatan | Room utama, room pendukung, skor keyakinan, sinyal yang cocok, status (otomatis/triase/dikonfirmasi) | Milik Perkara; riwayatnya tercatat di log audit |
| Perkara | Nomor LP, tempus & locus delicti, rezim KUHP, status, unit pemilik | Punya Pasal, Pihak, Kronologis, RTLS, Dokumen |
| Pasal | Nomor, UU, versi berlaku, unsur-unsur, ancaman pidana | Dipakai Perkara; unsur ditautkan ke Alat bukti |
| Pihak | NIK, peran (tersangka/saksi/korban/korporasi), status rentan | Terlibat di Perkara; punya BAP |
| Entri kronologis | Waktu, tempat, perbuatan, jalur, tingkat keyakinan | Merujuk Pihak, Unsur, Dokumen sumber |
| Tindakan RTLS | Unsur target, PJ, tenggat, status, sumber kebutuhan | Milik Perkara; ditutup oleh Dokumen |
| Ahli | Bidang, instansi, sertifikasi, konflik kepentingan | Menerima Permintaan Ahli; menulis BAP Ahli |
| Barang bukti | Label/QR, jenis, hash (elektronik), lokasi, status | Riwayat rantai penguasaan |
| Tahanan | Jenis, mulai, perpanjangan, batas akhir | Milik Pihak tersangka |
| Dokumen | Jenis, versi, penanda tangan, hash | Melekat ke Perkara dan entitas lain |
| Log audit | Pengguna, aksi, waktu, objek, IP | Semua entitas |

**Notifikasi**

- Tenggat RTLS, masa tahanan, dan tenggat tahap Ahli: H-7, H-3, H-1 ke PJ dan atasannya.
- Masuknya P-19, BAP Ahli selesai, permintaan akses lintas room, dan putusan praperadilan.
- Kanal: dalam aplikasi, email dinas, dan pesan singkat; isi notifikasi tidak memuat identitas korban rentan.

**Laporan**

- Laporan bulanan per room: perkara masuk, selesai (P-21, SP3, RJ), tunggakan, rata-rata waktu penyelesaian.
- Laporan kinerja Ahli: waktu respons per bidang dan per instansi.
- Laporan kepatuhan Wassidik: pelanggaran tenggat, pemeriksaan tanpa rekaman, berkas dengan P-19 berulang.
- Ekspor ke PDF dan Excel dengan watermark nama pengunduh.

## Non-fungsional, metrik, rilis, dan pertanyaan terbuka

**Kebutuhan non-fungsional**

- **Keamanan:** akses berbasis peran dan per perkara; enkripsi data saat disimpan dan dikirim; autentikasi dua faktor; data di server dalam negeri sesuai UU Pelindungan Data Pribadi (UU 27/2022).
- **Jejak audit:** setiap lihat, ubah, unduh, dan cetak dokumen tercatat dan tidak bisa dihapus.
- **Integritas bukti:** hash untuk setiap file bukti elektronik; rantai penguasaan tidak boleh putus.
- **Ketersediaan:** 99,5% pada jam kerja; mode luring untuk input kronologis dan BAP di lapangan, sinkron saat online.
- **Basis data hukum:** pasal dan aturan acara bisa diperbarui tim hukum tanpa rilis aplikasi, dengan versi dan tanggal berlaku.

**Metrik sukses (target 12 bulan setelah peluncuran, baseline diukur di bulan pertama)**

| Metrik | Target |
| --- | --- |
| Berkas dengan rujukan pasal KUHP yang benar saat pelimpahan | ≥ 98% |
| Penurunan rata-rata jumlah P-19 per berkas | − 40% |
| Rata-rata waktu dari SPDP ke P-21 | − 25% |
| Tindakan RTLS selesai tepat waktu | ≥ 85% |
| Waktu dari permintaan Ahli ke BAP Ahli | − 30% |
| Pelanggaran batas waktu penahanan | 0 |

**Rencana rilis**

1. **Fase 1 (MVP):** room per direktorat/subdit/unit dengan hak akses dan penempatan perkara otomatis (berbasis aturan pasal/UU, pihak, bukti, dan locus) + antrean triase, berkas digital, basis data pasal KUHP baru + peralihan, kronologis, RTLS dasar, checklist kelengkapan. Uji coba di 2 room direktorat (mis. Tipidsiber dan Tipidkor).
2. **Fase 2:** modul Ahli lengkap + portal Ahli, saran RTLS otomatis, deteksi kontradiksi, dasbor atasan, barang bukti dan tahanan (Fitur 5), hak para pihak (Fitur 6), RJ/SP3/praperadilan (Fitur 7), integrasi BSrE, Labfor, dan PPATK.
3. **Fase 3:** integrasi pengiriman berkas dan P-19 dengan Kejaksaan, tanda tangan elektronik tersertifikasi, analitik lintas satuan.

**Asumsi & pertanyaan terbuka**

- [ ] **RTLS** diartikan sebagai *Rencana Tindak Lanjut Sidik*. Mohon konfirmasi jika maksudnya lain.
- [ ] Nomor UU KUHAP baru dan pasal-pasal acara (alat bukti, batas penahanan) perlu dikonfirmasi tim hukum.
- [ ] Tabel pemetaan pasal lama → baru perlu diverifikasi pasal per pasal sebelum dimuat ke sistem.
- [ ] Instansi pengguna utama (Polri, PPNS, atau keduanya) menentukan template berkas dan alur persetujuan.
- [ ] Apakah sistem harus terhubung dengan aplikasi penyidikan yang sudah ada?
- [ ] Siapa pemilik dan pengelola direktori Ahli, dan bagaimana biaya Ahli dianggarkan?
- [ ] Struktur room memakai direktorat Bareskrim, Polda, atau keduanya? Sumber data struktur organisasi dan data personel (untuk membentuk room dan anggotanya secara otomatis) perlu ditentukan.
- [ ] Aturan perkara lintas room: siapa yang mengonfirmasi room pendukung hasil analisis otomatis (Direktur room utama atau Kasubdit)?
- [ ] Ambang skor keyakinan penempatan otomatis sebelum perkara masuk antrean triase, dan siapa pemilik aturan penempatan.

## Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Basis data pasal salah atau tertinggal dari aturan pelaksana terbaru | Pasal keliru di berkas, P-19 naik | Tim hukum sebagai pemilik data, versi + tanggal berlaku, review per triwulan |
| Kebocoran data perkara atau identitas korban | Pelanggaran UU PDP, keselamatan korban | Akses per room, enkripsi, watermark ekspor, log audit, uji penetrasi berkala |
| Penyidik tetap memakai kertas/Excel | Data ganda, metrik tidak akurat | Uji coba 2 room, pelatihan, berkas hanya dianggap lengkap bila ada di sistem |
| Saran otomatis (RTLS, RJ, pasal) dianggap keputusan | Salah tafsir hukum | Label "saran", wajib konfirmasi manusia, alasan tercatat |
| Penempatan room otomatis keliru | Perkara ditangani direktorat yang salah, data terlihat oleh orang yang tidak berwenang | Alasan penempatan selalu ditampilkan, antrean triase untuk skor rendah, pelimpahan ulang butuh konfirmasi atasan, evaluasi akurasi aturan per triwulan |
| Koneksi lapangan buruk | Input tertunda | Mode luring dengan sinkronisasi dan deteksi konflik |
| Integrasi antar-instansi tertunda | Fase 3 mundur | Pengiriman berkas PDF terstandar sebagai cadangan, MoU disiapkan sejak fase 1 |
| Ahli eksternal enggan memakai portal | Permintaan Ahli tetap manual | Portal sederhana tanpa instalasi, opsi unggah oleh penyidik dengan verifikasi |

## User story utama dan kriteria penerimaan

| ID | User story | Kriteria penerimaan |
| --- | --- | --- |
| US-01 | Sebagai penyidik, saya memilih pasal dari KUHP baru agar berkas memakai rujukan yang berlaku. | Pasal menampilkan unsur dan ancaman; bila tempus delicti sebelum 2 Jan 2026, pasal lama tampil berdampingan dan kolom alasan wajib diisi. |
| US-02 | Sebagai penyidik, saya menyusun kronologis dari BAP agar uraian konsisten. | Entri tanpa sumber berstatus "belum didukung bukti"; dua sumber yang bertentangan memunculkan item RTLS klarifikasi. |
| US-03 | Sebagai Kanit, saya menyetujui RTLS dan melihat tenggatnya agar perkara tidak melewati batas waktu. | RTLS tidak aktif sebelum disetujui; dasbor menandai tindakan yang lewat atau H-3 tenggat. |
| US-04 | Sebagai penyidik, saya meminta keterangan Ahli dengan pertanyaan yang terkait unsur pasal. | Setiap pertanyaan tertaut minimal satu unsur; status permintaan terlihat sampai BAP Ahli diunggah. |
| US-05 | Sebagai Ahli, saya menerima bahan perkara dan mengunggah BAP Ahli lewat portal. | Ahli hanya melihat bahan yang dikirim kepadanya; setiap akses tercatat di log audit. |
| US-06 | Sebagai Kasubdit, saya memantau semua perkara di subdit saya. | Hanya perkara subditnya yang tampil; angka dasbor sama dengan jumlah perkara di daftar. |
| US-07 | Sebagai penyidik, saya mengirim berkas ke Jaksa hanya bila lengkap. | Tombol kirim nonaktif selama ada unsur dengan < 2 alat bukti atau checklist formil merah. |
| US-08 | Sebagai Wassidik, saya mengaudit kepatuhan hak tersangka. | Laporan menampilkan pemeriksaan tanpa advokat atau tanpa rekaman per room dan per periode. |
| US-09 | Sebagai penyidik, saya cukup mengisi data perkara tanpa memilih room. | Tidak ada kolom atau menu pilih room; setelah disimpan, perkara tampil di room hasil analisis beserta alasannya (mis. "Pasal UU ITE + bukti elektronik → Tipidsiber"). |
| US-10 | Sebagai Kasubdit, saya mengonfirmasi perkara yang penempatannya ragu-ragu. | Perkara dengan skor di bawah ambang masuk antrean triase; saya hanya memilih dari usulan room sistem, dan pilihan tercatat di log audit. |

## Glosarium

| Istilah | Arti |
| --- | --- |
| BAP | Berita Acara Pemeriksaan (saksi, tersangka, Ahli) |
| Gelar perkara | Rapat pembahasan perkara oleh penyidik dan atasan untuk menentukan langkah atau keputusan |
| LP | Laporan Polisi |
| Locus / tempus delicti | Tempat / waktu terjadinya tindak pidana |
| P-19 | Pengembalian berkas oleh Jaksa disertai petunjuk untuk dilengkapi |
| P-21 | Pemberitahuan dari Jaksa bahwa berkas sudah lengkap |
| PJ | Penanggung jawab |
| RJ | Keadilan restoratif (restorative justice) |
| Room | Ruang kerja digital per direktorat, subdit, atau unit; perkara masuk otomatis berdasarkan analisis data perkara |
| Triase | Antrean konfirmasi untuk perkara yang penempatan room otomatisnya ragu-ragu |
| RTLS | Rencana Tindak Lanjut Sidik |
| SP3 | Surat Perintah Penghentian Penyidikan |
| SPDP | Surat Pemberitahuan Dimulainya Penyidikan |
| Tahap I / Tahap II | Pengiriman berkas ke Jaksa / penyerahan tersangka dan barang bukti setelah P-21 |
| Wassidik | Pengawas Penyidikan |
