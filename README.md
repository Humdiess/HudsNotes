# HudsNotes

HudsNotes is an open-source, multi-user collaborative notepad and freeform sketching web app built with **Next.js 16 (App Router)**, **Supabase (`@supabase/ssr`)**, **Tiptap**, and **RoughJS**.

One unified scrollable canvas lets you type rich notes, highlight text with multi-color stabilo, pick fonts, paste draggable images, drop Comic Sans tables, draw Excalidraw-style diagrams directly on top of text, collaborate in real time across multiple browsers, and export crisp vector PDFs.

---

## Key Features

- **Unified Freeform Canvas (Samsung Notes + Excalidraw feel)**
  - Type flowing rich text (bold, italic, underline, H2, checklists, slash `/` commands, smart 1-click deletable code blocks).
  - **Normal Typing Stabilo & Font Selector**: 6 pastel text highlight colors + 4 fonts (`Sans`, `Comic`, `Serif`, `Mono`).
  - **Floating Anywhere Text Boxes** with tight character-only hit testing, **Draggable/Resizable Pasted Images (`Ctrl+V`)**, and **Comic Sans Tables**.
  - **Full-Page Ink & 12 Shapes**: Pen presets (`Pena`, `Spidol`, `Pensil`), real-time Stabilizer (`Off`, `Halus`, `Maks`), `Shift` straight lines, 24 adaptive colors + custom picker, 12 RoughJS shapes with hollow perimeter-only click-through, and 2-mode Eraser (`Sebagian` stroke-splitting & `Seluruh`).
  - **Multi-Select & Pro Shortcuts**: Lasso & Box selection, corner resize, live recolor/width/fill restyling, `Ctrl+C`/`X`/`V`/`D`/`A`/`Z`/`Y`, Arrow nudge, and single-key tool shortcuts (`V`, `T`, `P`, `H`, `E`, `R`, `O`, `A`).
  - **Smooth Cursor-Centered Zoom & 2D Pan**: Trackpad/mouse `Ctrl+Wheel`, 2-finger mobile pinch + simultaneous 2D pan, `Space + Drag`, middle-mouse drag, and dedicated Hand Pan button.
  - **Freely Movable, Dockable, Rotatable Toolbar**: Drag to any edge (Top, Bottom, Left, Right) or leave free-floating, switch Horizontal/Vertical, and toggle Floating Pill vs Fixed Edge Bar.
- **Nested Folders**: Multi-level folders inside folders with drag-and-drop reorganization and cycle protection.
- **Multi-User SaaS Auth**: Email + Password sign up / sign in and **Google OAuth** via Supabase Auth (`@supabase/ssr`).
- **Real-Time Multi-Browser Sync & Multiplayer**:
  - Instant cross-browser sync for your own workspace and live collaborative sessions.
  - Share any note as **Privat**, **Bisa Lihat (Read-only)**, or **Edit Bareng (Multiplayer)** via `/s/[token]` with live presence badges, live strokes, and multiplayer name-tag cursors.
- **Vector PDF Export**: Dedicated print-ready stylesheet exports crisp selectable text, pastel highlights, fonts, images, tables, and high-DPI canvas drawings to PDF without UI chrome.
- **Warm Library Light & Dark Themes**: Alabaster Paper (`Kertas`) and Charcoal (`Malam`) modes with WCAG AA verified contrast.

---

## Security & Privacy Architecture (Safe for Public Repos)

HudsNotes is designed so the repository can be **100% public** while running as a private, secure SaaS:

1. **AES-256-GCM Encryption at Rest (Per-User HKDF Keys)**
   - Every note's `title`, `content`, `plain_text`, `tags`, and every folder's `name` are encrypted on the server using **AES-256-GCM** with a per-user derived 256-bit key (`HKDF-SHA256(HUDSNOTES_ENCRYPTION_KEY, userId)`) before writing to Postgres.
   - Even someone inspecting the Supabase Table Editor sees only opaque ciphertext (`enc:v1:...`), never plaintext note contents.
2. **Strict Multi-Tenant Postgres RLS**
   - Every table (`public.folders`, `public.notes`, `public.auth_rate_limits`) has Row Level Security enabled with explicit `TO authenticated` / `TO anon` policies and `(select auth.uid()) = user_id` checks on both `USING` and `WITH CHECK`.
3. **Server-Verified Sessions & Hardening**
   - Uses `supabase.auth.getUser()` on the server (never trusts client-only session payloads).
   - Enforces strict Content-Security-Policy (`connect-src 'self' https://*.supabase.co wss://*.supabase.co`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, magic-byte image upload validation (<=5 MB), Zod validation on every API route, login rate limiting, and strict open-redirect guards on OAuth callbacks.
4. **Zero Secrets in Git**
   - `.env.local` and `.data/` are strictly gitignored. Never commit real keys or paste real secrets into `supabase/schema.sql`.

---

## Setup Guide (Local + Supabase + Google OAuth + Vercel)

### 1. Clone & Install

```bash
git clone https://github.com/<your-username>/hudsnotes.git
cd hudsnotes
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

Generate two random 64-character hex secrets:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set these in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
SUPABASE_STORAGE_BUCKET=note-assets
HUDSNOTES_SESSION_SECRET=YOUR_64_HEX_SESSION_SECRET
HUDSNOTES_ENCRYPTION_KEY=YOUR_64_HEX_ENCRYPTION_KEY
```

> Never lose `HUDSNOTES_ENCRYPTION_KEY` once users have saved notes. Back it up safely in a password manager and set the exact same value in Vercel.

### 3. Run Supabase SQL Schema

1. Open **Supabase Dashboard -> SQL Editor -> New Query**.
2. Copy the contents of [`supabase/schema.sql`](./supabase/schema.sql).
3. Replace `'REPLACE_WITH_YOUR_HUDSNOTES_SESSION_SECRET'` on line 16 with your exact `HUDSNOTES_SESSION_SECRET` value (do **not** commit that replacement back to Git).
4. Click **Run**. The script is 100% idempotent and safely creates tables, indexes, RLS policies, the `note-assets` bucket, and Realtime publications.

### 4. Enable Authentication & Google OAuth in Supabase

1. Go to **Supabase Dashboard -> Authentication -> URL Configuration**:
   - **Site URL**: `https://your-app.vercel.app` (or `http://localhost:3000` for local dev).
   - **Redirect URLs**: Add both:
     - `http://localhost:3000/api/auth/callback`
     - `https://your-app.vercel.app/api/auth/callback`
2. Go to **Authentication -> Providers -> Email**:
   - Enabled by default. Toggle **Confirm email** on or off depending on whether you want instant signup without email verification.
3. **(Optional) Enable Google Sign-In / Sign-Up**:
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth 2.0 Client ID (Web Application)**.
   - Add Authorized Redirect URI: `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
   - Copy **Client ID** and **Client Secret** into **Supabase Dashboard -> Authentication -> Providers -> Google**, then enable Google.

### 5. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 6. Deploy to Vercel

1. Import this GitHub repository in Vercel.
2. Add the same environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `HUDSNOTES_SESSION_SECRET`, `HUDSNOTES_ENCRYPTION_KEY`) in **Vercel Project Settings -> Environment Variables**.
3. Deploy and add your production Vercel domain to Supabase **Authentication -> URL Configuration -> Redirect URLs**.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` | Open Command Palette |
| `Ctrl+\` | Toggle Sidebar |
| `Ctrl+Alt+N` | Create New Note |
| `Ctrl+V` | Paste image or copied canvas objects |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+D` | Copy / Cut / Duplicate selected canvas objects |
| `Ctrl+A` | Select all canvas objects (in Select mode) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo strokes & shapes |
| `Ctrl+Wheel` / `Ctrl+0` / `+` / `-` | Cursor-centered zoom & reset |
| `Space + Drag` / Middle Mouse | Simultaneous 2D canvas pan |
| `V` `T` `P` `H` `E` `R` `O` `A` | Select / Type / Pen / Highlighter / Eraser / Rect / Ellipse / Arrow |
| `Arrow Keys` (+ `Shift`) | Nudge selected objects (`2px` / `12px`) |

---

## License

MIT
