# Deploy ke Hostinger (paket Business) — `bap.imzack.id`

Untuk **server demo dengan data contoh**. Shared hosting tidak layak untuk data perkara sungguhan; untuk produksi pakai VPS/server instansi.

Ringkas arsitekturnya:

| Bagian | Di mana |
|---|---|
| Aplikasi Next.js | Hostinger → **Node.js Web App** (build standalone otomatis dari GitHub) |
| Database PostgreSQL | **Neon** (gratis, region Singapura) — Hostinger shared tidak menyediakan PostgreSQL |
| Berkas & data OCR | Folder di akun Hostinger, di **luar** folder aplikasi |
| Pemindai tenggat | hPanel **Cron Jobs** → memanggil `/api/cron/pindai` |

---

## 1. Siapkan database di Neon

1. Daftar di https://neon.tech → **Create project**.
   - Postgres version: **17**
   - Region: **AWS Asia Pacific (Singapore)**
2. Di **Connection details**, matikan *Connection pooling* lalu salin connection string-nya, contoh:
   `postgresql://neondb_owner:xxxx@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
3. Tambahkan `&connection_limit=5` di belakangnya. Ini nilai **`DATABASE_URL`**.

## 2. Buat kunci rahasia (di laptop)

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # → KUNCI_ENKRIPSI
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"      # → CRON_SECRET
```

Simpan keduanya. **`KUNCI_ENKRIPSI` tidak boleh berubah** setelah data masuk — NIK dan berkas terenkripsi dengan kunci ini.

## 3. Isi database dari laptop (sekali saja)

Dari folder `web/` di laptop, dengan nilai dari langkah 1–2:

```bash
export DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require&connection_limit=5"
export KUNCI_ENKRIPSI="...kunci dari langkah 2..."
npx prisma migrate deploy      # membuat semua tabel
npx prisma db seed             # data contoh: room, data hukum, 10 perkara, akun demo
unset DATABASE_URL KUNCI_ENKRIPSI
```

Seed memakai `KUNCI_ENKRIPSI` yang sama dengan server — kalau berbeda, data NIK contoh tidak bisa dibuka.

## 4. Buat Node.js Web App di hPanel

1. hPanel → **Websites** → **Add website** → **Node.js Web App**.
2. Domain: pilih/ketik **`bap.imzack.id`** (kalau belum ada, buat dulu di *Domains → Subdomains*).
3. Sumber: **Import Git repository** → hubungkan GitHub → repo **`jakaprayudha/crime-app`**, branch **`main`**.
4. Pengaturan build (biasanya terdeteksi otomatis):
   - Node.js version: **20.x** (atau 22.x)
   - Root directory: `/` (repo ini sudah berisi aplikasi di akar)
   - Install: `npm install` · Build: `npm run build`
5. **Environment variables** — isi sebelum deploy pertama:

| Nama | Nilai |
|---|---|
| `DATABASE_URL` | connection string Neon (langkah 1) |
| `KUNCI_ENKRIPSI` | dari langkah 2 |
| `CRON_SECRET` | dari langkah 2 |
| `PENYIMPANAN_DIR` | `/home/<user-hostinger>/bap-data/storage` |
| `OCR_DATA_DIR` | `/home/<user-hostinger>/bap-data/ocr` |
| `URL_APLIKASI` | `https://bap.imzack.id` |
| `MODE_DEMO` | `true` (masuk cepat akun demo — **hanya untuk server demo**) |
| `AI_SCREENING_MODE` | `SIMULASI` (atau `AKTIF` + `ANTHROPIC_API_KEY` bila sudah disetujui) |
| `WAJIB_2FA` | `true` |

   `<user-hostinger>` terlihat di **File Manager** (mis. `u123456789`). Folder `bap-data` dibuat otomatis oleh aplikasi; bila hosting menolak menulis di sana, buat dulu lewat File Manager.
6. Klik **Deploy**. Build pertama ±3–6 menit.

## 5. HTTPS

hPanel memasang SSL gratis untuk subdomain. Pastikan aktif (**Security → SSL**) — cookie sesi hanya dikirim lewat HTTPS.

## 6. Cron pemindai tenggat

hPanel → **Advanced → Cron Jobs** → *Custom*, setiap **15 menit** (`*/15 * * * *`):

```bash
wget -q -O /dev/null "https://bap.imzack.id/api/cron/pindai?kunci=<CRON_SECRET>"
```

Ini menjalankan pemindaian tenggat RTLS, masa tahanan, barang bukti, Ahli, pengiriman notifikasi, dan sisa antrean OCR. (Aplikasi juga memindai sendiri saat ada yang membuka halaman; cron adalah cadangan.)

## 7. Periksa

1. Buka https://bap.imzack.id/login → muncul panel **Masuk cepat (mode demo)**.
2. Klik **Penyidik** → buka perkara → tab **Berkas** → unggah BAP (PDF/foto) → panel **Screening BAP** terisi.
   OCR pertama kali mengunduh data bahasa (±6 MB) — butuh beberapa detik lebih lama.
3. Cek cron: `curl -s "https://bap.imzack.id/api/cron/pindai?kunci=<CRON_SECRET>"` → `{"ok":true,...}`.

## Update berikutnya

Push ke branch `main` → di hPanel klik **Redeploy** (atau aktifkan auto-deploy). Bila ada **migrasi baru** di `prisma/migrations/`, jalankan dulu dari laptop:

```bash
DATABASE_URL="<neon>" npx prisma migrate deploy
```

## Batasan paket Business

- RAM & CPU terbatas: OCR PDF pindaian panjang bisa lambat atau terhenti; batas halaman OCR dapat diturunkan dengan `OCR_MAKS_HALAMAN="20"`.
- Database ada di Singapura (Neon) — sedikit latensi, dan data berada di luar negeri. **Jangan** isi dengan data perkara sungguhan.
- Penyimpanan berkas memakai kuota disk hosting; backup folder `bap-data` secara berkala.
