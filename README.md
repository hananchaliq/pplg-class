# Album Kenangan Digital 3D — Kelas XII PPLG 1 (MAKN Ende)

Website album kenangan digital interaktif untuk **Kelas XII PPLG 1 (Pengembangan Perangkat Lunak dan Gim), Madrasah Aliyah Kejuruan Negeri Ende (MAKN Ende)**, Kabupaten Ende, Nusa Tenggara Timur.

Dirancang dengan estetika **nostalgia hangat sore hari** serta **arsitektur visual dua tingkat (`useVisualTier`)**:
- **Tier `hd` (Desktop Mampu)**: Adegan 3D prosedural murni menggunakan Three.js + GSAP (Meja Belajar Saat Senja, Tali Polaroid Catenary dengan pegas, Buku Kenangan Bersampul Kain dengan halaman melengkung dan tulisan tangan *Caveat*, serta Papan Tulis Kapur Dream Board).
- **Tier `simple` (Mobile / Hemat Daya / Reduced Motion)**: Tampilan 2D/SVG hangat yang ringan, cepat, dan ramah sentuhan.

---

## 1. Arsitektur Database: Firebase Cloud Firestore (Paket Spark 100% Gratis)

Seluruh data kelas **dan** foto WebP terkompresi disimpan 100% di **Firebase Cloud Firestore Standard Edition (Spark Free Plan — tanpa kartu kredit)**:
- **Kuota Gratis Spark:** 1 GiB penyimpanan, 50.000 read/hari, 20.000 write/hari, 20.000 delete/hari.
- **Hemat Kuota Read:** Snapshot terpublikasi (`system/public_snapshot`) + cache memori server memungkinkan pembacaan seluruh data halaman publik hanya memakai **1 read Firestore** per cold-load.
- **Penyimpanan Foto Mandiri:** Foto yang diunggah siswa/admin dikompresi otomatis di browser menjadi WebP (~100–350 KB) dan disimpan di koleksi `media_files` (dengan auto-chunking bila > 700 KB), lalu disajikan melalui `/api/media/[id]` dengan header `Cache-Control: public, max-age=31536000, immutable` agar browser & CDN hanya membaca Firestore 1 kali per foto.
- **Keamanan Ketat:** Seluruh operasi Firestore berjalan di sisi Next.js Server dengan akun autentikasi khusus server (`FIREBASE_SERVER_UID`) yang dikunci di `firestore.rules`. Pesan Kapsul Waktu selalu di-mask oleh server sebelum `unlock_at`, dan suara polling memakai **Firestore Transaction** (`poll_votes/{pollId}_{voterHash}`) agar anti-duplikat suara.

---

## 2. Cara Menjalankan Proyek Secara Lokal

```bash
# 1. Instal dependensi (menggunakan pnpm)
pnpm install

# 2. Pastikan .env.local sudah terisi (salin dari .env.example)

# 3. Jalankan server pengembangan (port 3000)
pnpm run dev

# 4. Jalankan unit test
pnpm run test

# 5. Build produksi
pnpm run build
```

---

## 3. Konfigurasi Variabel Lingkungan (`.env.local` & Vercel)

Salin `.env.example` menjadi `.env.local` (dan masukkan variabel yang sama ke **Vercel → Project Settings → Environment Variables** saat deploy):

```env
FIREBASE_API_KEY="..."
FIREBASE_AUTH_DOMAIN="project-id.firebaseapp.com"
FIREBASE_PROJECT_ID="project-id"
FIREBASE_STORAGE_BUCKET="project-id.firebasestorage.app"
FIREBASE_MESSAGING_SENDER_ID="..."
FIREBASE_APP_ID="..."
FIREBASE_DATABASE_ID="(default)"

# Akun server khusus yang diizinkan di firestore.rules
FIREBASE_SERVER_EMAIL="server@pplg-unox.makn-ende.local"
FIREBASE_SERVER_PASSWORD="..."
FIREBASE_SERVER_UID="..."

# Autentikasi Admin & Kode Kelas
ADMIN_PASSCODE="GANTI_DENGAN_SANDI_ADMIN_YANG_KUAT"
ADMIN_SESSION_SECRET="GANTI_DENGAN_RANDOM_HEX_64_KARAKTER"
CLASS_PASSCODE="GANTI_DENGAN_KODE_KELAS_RAHASIA"
```

---

## 4. Migrasi Data Lama atau Isi Data Awal Opsional

- **Memindahkan data & foto dari deployment/database lama ke Firebase Firestore:**
  ```bash
  # Dari website lama yang sedang live (publik + admin untuk pending & kapsul terkunci):
  pnpm run migrate -- --source-url=https://domain-lama.vercel.app --admin-passcode=ADMIN-MAKN-ENDE

  # Atau dari file JSON hasil ekspor / manifest.json Vercel Blob:
  pnpm run migrate -- --file=./backup.json
  ```
- **Mengisi data awal contoh (opsional, dari `lib/seed-data.ts`):**
  ```bash
  pnpm run seed
  ```
- **Deploy aturan keamanan Firestore (`firestore.rules`):**
  ```bash
  npx -y firebase-tools@latest deploy --only firestore
  ```
