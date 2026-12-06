# HudsNotes

Notepad lintas perangkat bergaya bersih ala Samsung Notes dan Apple Notes: sidebar folder dan catatan di kiri, satu kanvas kertas menyatu di kanan (ketik bebas, taruh teks di posisi mana saja, sisip gambar dan tabel Comic Sans yang bisa digeser, lalu coret/stabilo/diagram Excalidraw langsung di atas ketikan).

## Fitur Utama

- **Satu Lembar Menyatu (Unified Canvas)**: ketik normal, klik 2x ruang kosong mana saja untuk teks bebas melayang, tempel gambar (`Ctrl+V` atau drag & drop), tambah tabel Comic Sans bebas geser, lalu coret/stabilo/panah/bentuk Excalidraw langsung di atas teks, gambar, dan tabel.
- **Manajemen Folder**: buat, ganti nama, filter, dan hapus folder aman (menghapus folder tidak menghapus catatan di dalamnya). Pindahkan catatan antar folder dalam 1 klik dari header catatan.
- **Standar Resmi Supabase SSR (`@supabase/ssr`)**: memakai `src/utils/supabase/{server,client,middleware}.ts` dan `src/proxy.ts` (Next.js 16) dengan RLS Postgres terproteksi dan indeks foreign key.
- **Sesi Panjang & Aman**: password masuk satu kali (cookie `HttpOnly` bertanda tangan HMAC-SHA256 bertahan 1 tahun, hash scrypt khusus server, tanpa kebocoran plaintext di browser atau git).

## Setup Supabase (Wajib)

1. Buka Supabase Dashboard -> **SQL Editor** dan buka file `supabase/schema.sql`.
2. Ganti `'REPLACE_WITH_YOUR_HUDSNOTES_SESSION_SECRET'` pada baris `insert into private.vault_config` dengan nilai `HUDSNOTES_SESSION_SECRET` milikmu (32+ karakter acak), lalu jalankan SQL-nya.
3. Isi `.env.local` (untuk lokal) dan Environment Variables di Vercel:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   SUPABASE_STORAGE_BUCKET=note-assets
   HUDSNOTES_SESSION_SECRET=string-acak-minimal-32-karakter
   ```
   *(Opsional)* Jika ingin mengubah password masuk, buat hash dengan `node scripts/hash-password.mjs "PasswordBaru"` lalu pasang ke `HUDSNOTES_PASSWORD_HASH`.

## Jalankan Lokal

```bash
npm install
npm run dev
```

## Deploy ke Vercel

1. Import repositori ini di [Vercel](https://vercel.com).
2. Tambahkan 4 environment variable dari bagian Setup Supabase di atas.
3. Klik **Deploy**.

## Pintasan Keyboard

- `Ctrl+K` / `Cmd+K`: Buka perintah cepat & pencarian catatan
- `Ctrl+\` / `Cmd+\`: Sembunyikan atau tampilkan sidebar
- `Ctrl+Alt+N`: Buat catatan baru
- `Esc`: Kembali cepat dari alat coret ke mode Ketik
- `/` di dalam editor: Sisipkan tabel, mode coret, gambar, checklist, atau tanggal hari ini
- `Ctrl+V`: Tempel gambar langsung ke kanvas
