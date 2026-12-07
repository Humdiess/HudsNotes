<div align="center">

<img src="public/hudsnotes-icon.png" alt="Logo HudsNotes" width="96" height="96" />

# HudsNotes

### **Kebebasan Mencatat.**

Satu kanvas tulis dan sketsa kolaboratif yang terbuka kodenya, namun tetap menjaga privasi catatan tiap pengguna di database.

<p>
  <img src="https://img.shields.io/badge/Next.js-16_App_Router-1C1C1E?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/Supabase-Auth_+_RLS_+_Realtime-2F6F4E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Encryption-AES--256--GCM-9A5400?style=flat-square" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/License-MIT-575652?style=flat-square" alt="MIT License" />
</p>

[Fitur Utama](#fitur-utama) · [Arsitektur Privasi](#arsitektur-privasi-anti-culik-data) · [Panduan Setup](#panduan-setup-lokal-supabase--vercel) · [Pintasan Keyboard](#pintasan-keyboard)

</div>

---

## Kenapa HudsNotes?

Banyak aplikasi catatan memaksa kamu memilih antara mengetik teks yang kaku atau menggambar di papan tulis terpisah. HudsNotes menyatukan keduanya di atas satu lembar kertas bebas gulir: ketik materi kuliah, sorot kalimat dengan stabilo warna, tempel dan ubah ukuran gambar dari 8 titik secara bebas, tambahkan tabel bergaya Comic Sans, coret diagram langsung di atas teks, lalu ajak teman menyunting bersama dari browser mana saja.

---

## Fitur Utama

| Area | Kemampuan |
| :--- | :--- |
| **Kanvas Teks + Sketsa Terpadu** | Mengetik teks kaya (Tiptap: tebal, miring, garis bawah, H2, checklist, perintah `/`, blok kode 1-klik hapus) sekaligus menggambar langsung di lapisan yang sama. |
| **Stabilo & Pilihan Font** | 6 warna stabilo teks pastel dan 4 gaya huruf (`Sans`, `Comic`, `Serif`, `Mono`) untuk mode ketik biasa. |
| **Seleksi & Skala 8 Titik** | Pilih gambar, tabel, kotak teks bebas, shape, maupun banyak objek sekaligus. Tarik 4 sudut melingkar (skala proporsional) atau 4 sisi pil dengan indikator dimensi langsung (`W x H`), ditambah bilah aksi klik-saja tanpa popup hover yang mengganggu. |
| **Tinta Presisi & 12 Bentuk** | Ujung `Pena`, `Spidol`, dan `Pensil`, Stabilizer 3 tingkat (`Off`, `Halus`, `Maks`), garis lurus dengan `Shift`, 24 warna adaptif + warna kustom, 12 bentuk RoughJS (kotak kosong hanya terklik di tepi garis), serta Penghapus 2 mode (`Sebagian` dan `Seluruh`). |
| **Navigasi Halus Desktop & HP** | Zoom berpusat ke kursor (`Ctrl+Wheel`), cubit 2 jari + geser 2 arah di layar sentuh tanpa coretan nyasar, `Space + Seret`, klik tengah mouse, dan tombol Hand Pan. |
| **Toolbar Bebas Pindah & Putar** | Seret toolbar ke tepi Atas, Bawah, Kiri, Kanan, atau biarkan melayang bebas. Putar Horizontal/Vertikal (sub-toolbar otomatis ikut vertikal tanpa scrollbar) dan pilih gaya Floating atau Fixed. |
| **Pustaka Model Tree Explorer** | Folder bersarang layaknya VS Code / Notion dengan garis cabang vertikal, buat catatan langsung di dalam folder, dan drag-and-drop folder maupun catatan. |
| **Multiplayer & Sinkronisasi Realtime** | Perubahan tersinkron otomatis di semua browser yang terbuka. Bagikan tautan `/s/[token]` dengan izin `Privat`, `Bisa Lihat`, atau `Edit Bareng (Multiplayer)` lengkap dengan kursor nama langsung. |
| **Ekspor PDF Vektor** | Lembar cetak khusus menghasilkan PDF tajam dengan teks yang bisa diseleksi, stabilo, gambar, tabel, dan coretan tanpa elemen antarmuka. |
| **Tema Pustaka Kertas & Malam** | Tema terang `Kertas` (#FAF9F6) dan gelap `Malam` (#141416) dengan aksen tinta amber dan kontras WCAG AA. |

---

## Arsitektur Privasi ("Open Source, Anti Culik Data")

Repositori ini dirancang agar aman dibuka untuk publik sambil berjalan sebagai SaaS multi-pengguna:

```mermaid
flowchart LR
  U["Browser Pengguna (Email / Google OAuth)"] --> API["Next.js Server Routes (Zod + Auth getUser)"]
  API --> KDF["HKDF-SHA256 + AES-256-GCM (Kunci per Akun)"]
  KDF --> DB["Supabase Postgres (RLS auth.uid = user_id · Ciphertext enc:v1)"]
  U <--> RT["Supabase Realtime (Presence + Broadcast)"]
```

1. **Enkripsi AES-256-GCM per akun sebelum masuk Postgres**
   - Judul catatan, seluruh isi teks/kanvas, tag, dan nama folder dienkripsi di server memakai kunci unik hasil turunan `HKDF-SHA256(HUDSNOTES_ENCRYPTION_KEY, userId)`.
   - Siapa pun yang membuka Table Editor Supabase hanya melihat ciphertext `enc:v1:...`, bukan teks asli milik pengguna.
2. **Isolasi Multi-Tenant Row Level Security (RLS)**
   - Tabel `public.folders`, `public.notes`, dan `public.auth_rate_limits` mengunci pembacaan dan penulisan dengan `(select auth.uid()) = user_id` pada `USING` dan `WITH CHECK`.
   - Tautan berbagi `/s/[token]` berjalan lewat fungsi RPC `SECURITY DEFINER` yang ketat pada token acak 128-bit sehingga tabel utama tetap tidak bisa di-list oleh orang luar.
3. **Verifikasi Server & Perlindungan Dasar**
   - Sesi diverifikasi lewat `supabase.auth.getUser()` di server.
   - Header keamanan aktif (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`), validasi magic-byte unggahan gambar (`<= 5 MB`), validasi skema Zod di setiap API route, rate-limit login, dan guard open-redirect pada callback OAuth.
4. **Nol Rahasia di Git**
   - `.env.local` dan `.data/` diabaikan oleh `.gitignore`. Jangan pernah menuliskan kunci sungguhan ke file yang dilacak Git.

---

## Panduan Setup (Lokal, Supabase & Vercel)

### 1. Clone & Pasang Dependensi

```bash
git clone https://github.com/Humdiess/Huds-Notes.git
cd Huds-Notes
npm install
```

### 2. Siapkan Variabel Lingkungan

Salin `.env.example` menjadi `.env.local`:

```bash
cp .env.example .env.local
```

Buat dua kunci acak 64 karakter hex:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Isi `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF_KAMU.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_KEY_KAMU
SUPABASE_STORAGE_BUCKET=note-assets
HUDSNOTES_SESSION_SECRET=ISI_64_HEX_SESSION_SECRET
HUDSNOTES_ENCRYPTION_KEY=ISI_64_HEX_ENCRYPTION_KEY
```

> Simpan salinan `HUDSNOTES_ENCRYPTION_KEY` di password manager. Kunci ini diperlukan untuk mendekripsi catatan pengguna dan harus bernilai sama saat deploy ke Vercel.

### 3. Jalankan Skema SQL di Supabase

1. Buka **Supabase Dashboard -> SQL Editor -> New Query**.
2. Salin seluruh isi [`supabase/schema.sql`](./supabase/schema.sql).
3. Ganti `'REPLACE_WITH_YOUR_HUDSNOTES_SESSION_SECRET'` pada baris 16 dengan nilai `HUDSNOTES_SESSION_SECRET` milikmu (jangan di-commit kembali ke Git).
4. Klik **Run**. Skrip ini idempoten: aman dijalankan ulang untuk membuat tabel, indeks, kebijakan RLS, fungsi RPC berbagi catatan, bucket `note-assets`, dan publikasi Realtime.

### 4. Aktifkan Auth & Google OAuth di Supabase

1. Masuk ke **Authentication -> URL Configuration**:
   - **Site URL**: `https://domain-vercel-kamu.vercel.app` (atau `http://localhost:3000` untuk lokal).
   - **Redirect URLs**: tambahkan `http://localhost:3000/api/auth/callback` dan `https://domain-vercel-kamu.vercel.app/api/auth/callback`.
2. Masuk ke **Authentication -> Providers -> Email**: aktif secara bawaan. Kamu bisa mematikan atau menyalakan **Confirm email** sesuai kebutuhan.
3. **(Opsional) Login & Daftar dengan Google**:
   - Buat **OAuth 2.0 Client ID (Web Application)** di [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
   - Tambahkan Authorized Redirect URI: `https://PROJECT_REF_KAMU.supabase.co/auth/v1/callback`.
   - Salin **Client ID** dan **Client Secret** ke **Supabase Dashboard -> Authentication -> Providers -> Google**, lalu aktifkan.

### 5. Jalankan di Lokal

```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000).

### 6. Deploy ke Vercel

1. Impor repositori GitHub ini di dashboard Vercel.
2. Masukkan 5 variabel lingkungan yang sama pada **Settings -> Environment Variables**.
3. Deploy, lalu tambahkan domain produksi Vercel ke **Redirect URLs** di Supabase Authentication.

---

## Pintasan Keyboard

| Pintasan | Aksi |
| :--- | :--- |
| `V` `P` `E` `H` `R` `O` `A` `T` | Pemilih objek / Pena / Penghapus / Stabilo / Kotak / Elips / Panah / Ketik |
| `Ctrl+K` | Buka palet perintah cepat |
| `Ctrl+\` | Sembunyikan atau tampilkan sidebar Pustaka |
| `Ctrl+Alt+N` | Buat catatan baru |
| `Ctrl+V` | Tempel gambar atau objek kanvas yang disalin |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+D` | Salin / Potong / Duplikat objek terpilih |
| `Ctrl+A` | Pilih semua objek kanvas (saat di mode Pemilih) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Urungkan / Ulangi coretan |
| `Ctrl+Wheel` / `Ctrl+0` | Zoom presisi ke kursor / Reset ke 100% |
| `Space + Seret` / Klik tengah | Geser kanvas 2 arah bebas |
| `Tombol Panah` (+ `Shift`) | Geser halus objek terpilih (`2px` / `12px`) |

---

## Lisensi

[MIT](./LICENSE) · Dibuat untuk kebebasan mencatat.
