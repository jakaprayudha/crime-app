# Roadmap Pengembangan — Sistem Berkas Perkara

Acuan: [PRD](PRD.md). Setiap fase bisa dikerjakan dengan perintah **"kerjakan fase N"**. Fase dikerjakan berurutan karena fase berikutnya memakai hasil fase sebelumnya.

Fase 0–8 = **MVP (PRD Fase 1)**. Fase 9–14 = **PRD Fase 2**. Fase 15 = **integrasi (PRD Fase 2–3)**.

| Fase | Nama | Cakupan (ID di PRD) | Selesai bila |
|---|---|---|---|
| 0 ✅ | Fondasi proyek | Stack, struktur repo, database, login + 2FA, peran pengguna, log audit dasar, seed data contoh | Bisa login sebagai tiap peran; setiap aksi tercatat di log audit |
| 1 ✅ | Room & hak akses | RM-01, RM-02, RM-03, RM-08, matriks hak akses; room dan anggota dibentuk otomatis dari data struktur organisasi & personel (tanpa menu room) | Penyidik hanya melihat perkara unitnya; Kanit/Kasubdit/Direktur/Wassidik sesuai RM-02 |
| 2 ✅ | Basis data hukum & aturan penempatan | Pasal, unsur, ancaman, kategori denda I–VIII, pemetaan lama→baru, aturan penempatan room (RM-12), versi + tanggal berlaku, UI pengelola aturan | Pasal dan aturan penempatan bisa diubah tanpa rilis; tiap versi punya tanggal berlaku |
| 3 ✅ | Perkara, pihak & penempatan otomatis | Buat perkara (LP, tempus/locus), pihak (NIK, korporasi, korban rentan), pilih pasal B-01, peralihan B-02, mesin penempatan RM-09/RM-10/RM-11, antrean triase, US-09, US-10 | Tidak ada pilihan room di form; perkara masuk room hasil analisis + alasannya; skor rendah masuk triase |
| 4 ✅ | Dokumen | B-06: unggah, versi, hash, OCR, jejak audit; struktur berkas (10 bagian) | Setiap dokumen punya versi + hash; riwayat perubahan terlihat |
| 5 ✅ | Kronologis | K-01, K-03, K-04, K-05, K-06 (dua jalur, sumber wajib, timeline + filter) | Entri tanpa sumber berstatus "belum didukung bukti"; tempus menentukan rezim KUHP |
| 6 ✅ | Matriks unsur & kelengkapan | B-03, B-04, B-07, US-07 (tombol kirim terkunci), ekspor PDF berkas | Kirim nonaktif bila ada unsur < 2 alat bukti atau checklist merah; PDF berurutan + nomor halaman |
| 7 ✅ | RTLS | Goal perkara/unsur/tindakan, R-02, R-03, R-04, B-08 (P-19 input manual → RTLS), notifikasi dalam aplikasi | RTLS aktif setelah disetujui; tak bisa "Selesai" tanpa dokumen; peringatan H-7/3/1 |
| 8 ✅ | Dasbor MVP | RM-06, R-05, US-06, laporan bulanan per room | Angka dasbor sama dengan jumlah di daftar perkara — **MVP siap uji coba** |
| 9 ✅ | Tahanan | TH-01–TH-04, B-05 | Penghitung masa tahanan + peringatan; pembebasan demi hukum ditandai otomatis |
| 10 ✅ | Barang bukti | BB-01–BB-05, QR serah terima, verifikasi ulang hash | Rantai penguasaan utuh dari sita sampai Tahap II |
| 11 ✅ | Ahli + portal Ahli | A-01–A-05, RM-07, alur 8 langkah, US-04, US-05 | Pertanyaan tertaut unsur; Ahli hanya melihat bahan yang dikirim |
| 12 ✅ | Otomasi | R-01 (saran RTLS), K-02 (kontradiksi), B-09 (draf resume), R-06 (RTLS massal dari gelar) | Kontradiksi waktu/tempat memunculkan RTLS klarifikasi; semua saran berlabel "saran" |
| 13 ✅ | Hak para pihak | HK-01–HK-08, US-08 | Laporan pemeriksaan tanpa advokat/rekaman per room dan periode |
| 14 ✅ | RJ, SP3, praperadilan + lintas room | Fitur 7, B-10, RM-04, RM-05, laporan Wassidik & Ahli, ekspor watermark, notifikasi email/SMS, mode luring | Perkara bisa ditutup "Selesai — RJ"/SP3; pelimpahan antar-room tanpa kehilangan riwayat |
| 15 ✅ | Integrasi eksternal | Aplikasi internal, Dukcapil, BSrE, Labfor, PPATK, Kejaksaan, Pengadilan, LPSK, Bapas | Bergantung spesifikasi API & MoU tiap instansi — dikerjakan per instansi |

## Keputusan

- **Stack** (dipakai sejak Fase 0): Next.js 15 + TypeScript, PostgreSQL, Prisma 6, Tailwind 4. Kode ada di folder `web/`. Penyimpanan file lokal/S3-kompatibel di server dalam negeri (mulai Fase 4).
- **Data pasal** di Fase 2 memakai data contoh dari PRD; data produksi menunggu verifikasi tim hukum.
- **Kesatuan perkara** (fase 3): diturunkan dari satuan pembuat. Perkara ditempatkan ke room yang jenisnya sesuai **di kesatuan yang sama** (Bareskrim tetap di Bareskrim, Polda tetap di Polda). Kalau room jenis itu tidak ada di kesatuan tersebut, perkara masuk triase.
- **Aturan peralihan untuk UU khusus**: pemetaan lama → baru hanya untuk KUHP. Untuk UU khusus dipakai versi yang berlaku pada tempus, dan UU yang belum berlaku ditolak.
- **OCR** (fase 4): berjalan di server dengan paket npm (tesseract.js + pdfjs + @napi-rs/canvas), tanpa paket sistem. Data bahasa diunduh sekali per server (`npm run ocr:unduh-bahasa`).
- **Tempus dari kronologis** (fase 5): yang dihitung hanya entri *peristiwa* yang tertaut ke minimal satu unsur pasal.
- **Batas waktu penahanan** di Fase 9 dibuat bisa dikonfigurasi, karena angka KUHAP baru belum dikonfirmasi.
- **Hitungan "dua alat bukti"** (fase 6): unsur terbukti bila didukung ≥ 2 dokumen aktif yang berbeda. Kalau keduanya satu jenis alat bukti (mis. dua BAP saksi), statusnya kuning sebagai peringatan, tetapi tidak menghalangi pengiriman. Daftar jenis alat bukti (KUHAP baru) menunggu konfirmasi tim hukum.
- **Kelengkapan formil** (fase 6): tanda tangan dan cap dicentang penyidik setelah mencocokkan dengan fisik dokumen, dan direset setiap kali versi baru diunggah.
- **P-19 & P-21** (fase 7): dicatat manual dari surat Kejaksaan sampai integrasi fase 15. Tenggat pemenuhan P-19 = 14 hari (`HARI_PEMENUHAN_P19`, angka KUHAP lama; KUHAP baru menunggu konfirmasi).
- **Persetujuan RTLS** (fase 7): pembuat tindakan tidak boleh menyetujuinya sendiri.
- **Rumus dasbor** (fase 8): *RTLS tepat waktu* = selesai sampai hari tenggat ÷ (selesai + yang belum selesai tetapi sudah lewat tenggat). *Perkara masuk* di laporan bulanan memakai tanggal LP. *Perkara aktif* = belum P-21 (SP3/RJ ditambahkan di fase 14).
- **Batas penahanan** (fase 9): angka sementara dari KUHAP lama (penangkapan 1 hari; penahanan penyidik 20 + PU 40 + PN 30 + 30 hari) dan UU SPPA (anak 7 + 8 hari), di `data/hukum/batas-penahanan.json`. Belum diverifikasi; tampil sebagai peringatan sampai tim hukum mengonfirmasi angka KUHAP baru.
- **Pengabaian penanda demi hukum** (fase 9): hanya untuk perpanjangan yang suratnya bertanggal sebelum masa berakhir tetapi terlambat dicatat; wajib alasan dan persetujuan atasan selain pengaju.
- **Serah terima barang bukti** (fase 10): konfirmasi internal = penerima login + memindai QR label (pengganti tanda tangan); pihak luar = berita acara bertanda tangan yang diunggah. Salinan forensik besar (> batas unggah) cukup dicatat hash-nya; verifikasi ulang hanya untuk salinan yang disimpan di sistem. Panduan penanganan khusus & batas harinya sementara, menunggu konfirmasi tim hukum/Labfor.
- **Ahli** (fase 11): tanda tangan BAP Ahli saat ini berupa pernyataan + login 2FA; tanda tangan elektronik tersertifikasi (BSrE) di fase 15. Tenggat tahap Ahli (3/17/24/31 hari) sementara, dapat diatur lewat env. Konflik kepentingan memblokir pemilihan Ahli (bukan sekadar peringatan).
- **Otomasi** (fase 12): deteksi kontradiksi memakai aturan (kemiripan kata + unsur/pihak/sumber), bukan model AI; ambang dapat disetel di `src/lib/otomasi/kontradiksi.ts`. Resume otomatis hanya draf — finalisasi diblokir sampai penanda draf dihapus penyidik.
- **Hak para pihak** (fase 13): daftar hak per peran, batas pemberitahuan keluarga 24 jam, dan syarat diversi (ancaman < 7 tahun; mulai ≤ 7 hari, selesai ≤ 30 hari) diambil dari KUHAP lama/UU SPPA sebagai angka sementara. Pemberitahuan hak bertanda tangan menjadi syarat menyelesaikan pemeriksaan; pelanggaran lain dicatat & dilaporkan (tidak memblokir).
- **Fase 14:** syarat RJ sementara (ancaman ≤ 5 tahun, kecuali Tipikor/TPPU/TPKS/TPPO/Narkotika, bukan residivis) — konfirmasi tim hukum. Data masuk dari luar dan putusan tidak pernah mengubah perkara tanpa tindakan petugas, kecuali pembukaan kembali SP3 yang diperintahkan putusan praperadilan. Dokumen asli tidak diberi tanda air (integritas hash); tanda air untuk salinan kerja, paket, dan laporan.
- **Fase 15:** dikerjakan sebagai lapisan integrasi + simulator + adapter HTTP generik bertanda tangan, karena spesifikasi API & MoU instansi belum ada. Produksi bawaan NONAKTIF; mengaktifkan satu instansi = isi URL/token/rahasia, sesuaikan format payload adapter HTTP dengan spesifikasinya, lalu ubah mode ke HTTP. Data masuk selalu ditahan sampai diterapkan petugas.
