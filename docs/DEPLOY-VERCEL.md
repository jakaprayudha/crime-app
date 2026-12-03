# Deploy ke Vercel

Untuk **server demo dengan data contoh**. Database dan berkas berada di layanan cloud luar negeri (region Singapura) — jangan isi dengan data perkara sungguhan.

| Bagian | Layanan | Catatan |
|---|---|---|
| Aplikasi | Vercel (region `sin1` Singapura, lihat `vercel.json`) | build otomatis dari GitHub |
| Database | **Neon** lewat Vercel Marketplace (Singapura) | `DATABASE_URL` diisi otomatis |
| Berkas | **Vercel Blob** (akses *private*) | tetap dienkripsi AES-256 oleh aplikasi |
| Cron | Vercel Cron (`vercel.json`) | paket Hobby: sekali sehari |

---

## 1. Buat kunci rahasia (di laptop)

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # → KUNCI_ENKRIPSI
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"      # → CRON_SECRET
```

**`KUNCI_ENKRIPSI` tidak boleh berubah** setelah ada data. Jangan pakai kunci dari `.env` laptop.

## 2. Impor proyek

1. https://vercel.com/new → **Import Git Repository** → `jakaprayudha/crime-app`.
2. Framework: **Next.js** (terdeteksi otomatis). Root directory: `./`. Build command: biarkan bawaan (Vercel memakai `npm run vercel-build`).
3. Buka **Environment Variables**, isi:

| Nama | Nilai |
|---|---|
| `KUNCI_ENKRIPSI` | dari langkah 1 |
| `CRON_SECRET` | dari langkah 1 |
| `MODE_DEMO` | opsional — di Vercel **otomatis aktif** (masuk cepat akun demo); isi `false` untuk mematikan |
| `AI_SCREENING_MODE` | `SIMULASI` (atau `AKTIF` + `ANTHROPIC_API_KEY` bila sudah disetujui) |
| `WAJIB_2FA` | `true` |

4. Klik **Deploy**. Deploy pertama boleh gagal saat dibuka (database belum ada) — lanjut ke langkah 3.

## 3. Hubungkan database & penyimpanan

Di halaman proyek → tab **Storage**:

1. **Create Database → Neon (Serverless Postgres)** → region **Singapore (ap-southeast-1)** → hubungkan ke proyek ini (semua environment).
   Vercel otomatis menambahkan `DATABASE_URL` (pooler) dan `DATABASE_URL_UNPOOLED` (langsung).
2. **Create → Blob** → hubungkan ke proyek. Vercel menambahkan `BLOB_READ_WRITE_TOKEN`; aplikasi otomatis menyimpan berkas di Blob.
3. Tab **Deployments** → deploy terakhir → **⋯ → Redeploy**. Saat build, migrasi database berjalan otomatis (`scripts/vercel-build.mjs`).

## 4. Isi data contoh (sekali, dari laptop)

Salin nilai `DATABASE_URL_UNPOOLED` dari **Settings → Environment Variables** (klik ikon mata), lalu di folder `web/`:

```bash
export DATABASE_URL="<nilai DATABASE_URL_UNPOOLED>"
export KUNCI_ENKRIPSI="<kunci dari langkah 1 — HARUS sama dengan di Vercel>"
npx prisma db seed            # room, data hukum, 10 perkara contoh, akun demo
unset DATABASE_URL KUNCI_ENKRIPSI
```

## 5. Domain `bap.imzack.id` (opsional)

1. Vercel → **Settings → Domains** → tambahkan `bap.imzack.id`.
2. Di hPanel Hostinger → **DNS / Nameservers** untuk `imzack.id` → tambah record:
   `CNAME` · nama `bap` · nilai `cname.vercel-dns.com` (ikuti nilai persis yang ditampilkan Vercel).
3. Tunggu status **Valid Configuration** — SSL dipasang otomatis.

Tanpa domain sendiri, aplikasi tetap bisa dibuka di `https://<nama-proyek>.vercel.app`.

## 6. Periksa

1. Buka `/login` → panel **Masuk cepat (mode demo)** muncul → klik **Penyidik**.
2. Buka perkara → **Berkas** → unggah BAP (**maks. 4 MB**) → panel **Screening BAP** terisi.
3. Tab **Logs** di Vercel menampilkan galat bila ada; notifikasi email/SMS tanpa SMTP tercatat sebagai `[outbox:…]`.

## Batasan Vercel (paket Hobby)

- **Unggahan maks. 4 MB per file** (batas request fungsi Vercel 4,5 MB). PDF pindaian besar perlu dikompres dulu.
- **Cron hanya sekali sehari** (23.00 UTC = 06.00 WIB). Aplikasi juga memindai tenggat sendiri saat halaman dibuka.
- **OCR** berjalan di fungsi serverless (maks. 300 detik); data bahasa OCR diunduh ulang setiap instans baru (±6 MB, beberapa detik).
- Paket Hobby untuk pemakaian non-komersial; untuk instansi gunakan paket Pro atau server sendiri.

## Update berikutnya

Push ke `main` → Vercel build & deploy otomatis; migrasi database baru ikut berjalan saat build.
