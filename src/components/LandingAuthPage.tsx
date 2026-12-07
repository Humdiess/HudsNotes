'use client';

import { useState } from 'react';
import type { AuthUser } from '@/types/note';
import { createClient as createSupabaseBrowserClient } from '@/utils/supabase/client';
import {
  EyeIcon,
  EyeOffIcon,
  MoonIcon,
  PdfIcon,
  ShieldLockIcon,
  SunIcon,
  UsersIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

interface LandingAuthPageProps {
  storageMode: 'supabase' | 'local';
  onAuthenticated: (payload: {
    user: AuthUser;
    storageMode: 'supabase' | 'local';
    legacyCount: { notes: number; folders: number };
  }) => void;
}

type ShowcaseTab = 'canvas' | 'multiplayer' | 'encrypted';

function getInitialOAuthError(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('authError') === 'oauth'
    ? 'Masuk dengan Google gagal atau dibatalkan. Silakan coba lagi.'
    : null;
}

export function LandingAuthPage({
  storageMode,
  onAuthenticated,
}: LandingAuthPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [showcase, setShowcase] = useState<ShowcaseTab>('canvas');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => getInitialOAuthError());
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  async function handleGoogleAuth() {
    setError(null);
    setInfoNotice(null);
    if (
      storageMode !== 'supabase' ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      setError('Login Google aktif saat terhubung ke Supabase Auth.');
      return;
    }

    setOauthLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/api/auth/callback`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (oauthErr) {
        setError(
          oauthErr.message ||
            'Gagal memulai login Google. Pastikan Google Provider sudah aktif di Supabase.'
        );
        setOauthLoading(false);
      }
    } catch {
      setError('Tidak dapat terhubung ke Google Sign-In.');
      setOauthLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    if (authTab === 'register' && displayName.trim().length < 2) {
      setError('Nama minimal 2 karakter.');
      return;
    }
    if (!email.trim()) {
      setError('Masukkan alamat email terlebih dahulu.');
      return;
    }
    if (authTab === 'register' && password.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }
    if (!password) {
      setError('Masukkan password terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        authTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const bodyPayload =
        authTab === 'register'
          ? { displayName: displayName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const payload = (await res.json()) as {
        authenticated?: boolean;
        needsEmailConfirm?: boolean;
        user?: AuthUser | null;
        storageMode?: 'supabase' | 'local';
        legacyCount?: { notes: number; folders: number };
        error?: { message?: string };
      };

      if (!res.ok) {
        setError(
          payload.error?.message ||
            (authTab === 'register'
              ? 'Gagal membuat akun.'
              : 'Email atau password salah.')
        );
        return;
      }

      if (payload.needsEmailConfirm) {
        setInfoNotice(
          'Akun berhasil dibuat. Cek kotak masuk email kamu untuk konfirmasi, lalu masuk kembali.'
        );
        setAuthTab('login');
        return;
      }

      if (payload.authenticated && payload.user) {
        onAuthenticated({
          user: payload.user,
          storageMode: payload.storageMode ?? 'supabase',
          legacyCount: payload.legacyCount ?? { notes: 0, folders: 0 },
        });
      }
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi internetmu.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Quiet Library Top Navigation */}
      <header className="w-full max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hudsnotes-icon.png"
            alt="HudsNotes"
            width={36}
            height={36}
            className="w-9 h-9 rounded-[10px]"
          />
          <div>
            <span className="font-bold text-base tracking-[-0.025em] block leading-none">
              HudsNotes
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              Ruang pustaka catatan & kanvas
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === 'light'
              ? 'Aktifkan mode gelap Malam'
              : 'Aktifkan mode terang Kertas'
          }
          className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] transition-colors"
        >
          {theme === 'light' ? <MoonIcon size={15} /> : <SunIcon size={15} />}
          <span>{theme === 'light' ? 'Malam' : 'Kertas'}</span>
        </button>
      </header>

      {/* Asymmetric Split Editorial Hero + Interactive Library Motion Desk + Auth Card */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-8 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
      >
        {/* Left Stage (7 cols): Library Editorial Intro + Live Animated Motion Graphics */}
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold">
              <ShieldLockIcon size={13} />
              <span>Terenkripsi AES-256-GCM · Realtime Multiplayer</span>
            </div>

            <h1 className="text-[clamp(2rem,1.5rem+2.2vw,3.15rem)] font-bold tracking-[-0.03em] leading-[1.1] text-[var(--text-primary)]">
              Satu meja tulis untuk semua catatan dan sketsa.
            </h1>

            <p className="text-[15px] sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-[54ch]">
              Ketik catatan kuliah, beri stabilo warna, coret diagram langsung di atas kertas, lalu bagikan link untuk kerja bareng secara langsung atau simpan sebagai PDF tajam.
            </p>
          </div>

          {/* Interactive Animated Library Desk Motion Graphic */}
          <div className="rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] overflow-hidden">
            {/* Showcase Window Bar + Interactive Scene Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/75">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--border-control)]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--border-control)]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]/60" />
                <span className="ml-2 text-[11px] font-medium text-[var(--text-secondary)]">
                  Rak Pustaka · ELDIG / Flip-Flop
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Pratinjau fitur HudsNotes"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-[9px] bg-[var(--bg-muted)]"
              >
                {(
                  [
                    { id: 'canvas', label: 'Coret & Teks' },
                    { id: 'multiplayer', label: 'Multiplayer' },
                    { id: 'encrypted', label: 'Terenkripsi' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={showcase === item.id}
                    onClick={() => setShowcase(item.id)}
                    className={`px-2.5 h-7 rounded-[7px] text-xs font-medium transition-colors ${
                      showcase === item.id
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Motion Stage (Warm Dotted Library Sheet) */}
            <div
              className="relative h-[250px] sm:h-[275px] p-5 overflow-hidden select-none"
              style={{
                backgroundImage:
                  'radial-gradient(circle, var(--border-subtle) 1.2px, transparent 1.2px)',
                backgroundSize: '20px 20px',
              }}
            >
              {showcase === 'canvas' && (
                <div className="relative h-full flex flex-col justify-between">
                  <div className="space-y-2 max-w-[65%]">
                    <p className="text-base sm:text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                      Rangkaian Digital · Bab 4
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      Output JK Flip-Flop berubah saat{' '}
                      <span className="relative inline-block px-1 text-[#1C1C1E] font-semibold">
                        <span
                          aria-hidden="true"
                          className="huds-motion-highlight absolute inset-0 rounded-[4px] bg-[#FEF08A]"
                        />
                        <span className="relative">clock rising edge</span>
                      </span>{' '}
                      aktif pada pin masukan.
                    </p>
                  </div>

                  {/* Self-Drawing Excalidraw Diagram SVG */}
                  <svg
                    viewBox="0 0 420 135"
                    className="w-full h-[135px] overflow-visible"
                    aria-hidden="true"
                  >
                    <rect
                      x="10"
                      y="16"
                      width="96"
                      height="96"
                      rx="5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      className="huds-motion-stroke text-[var(--text-primary)]"
                    />
                    <text
                      x="22"
                      y="46"
                      fontSize="16"
                      fontWeight="700"
                      fill="currentColor"
                      className="font-comic-note text-[var(--text-primary)]"
                    >
                      J
                    </text>
                    <text
                      x="22"
                      y="96"
                      fontSize="16"
                      fontWeight="700"
                      fill="currentColor"
                      className="font-comic-note text-[var(--text-primary)]"
                    >
                      K
                    </text>
                    <text
                      x="82"
                      y="46"
                      fontSize="15"
                      fontWeight="700"
                      fill="currentColor"
                      className="font-comic-note text-[var(--accent)]"
                    >
                      Q
                    </text>

                    {/* Animated connecting arrow */}
                    <path
                      d="M 112 44 C 148 44, 162 44, 198 44 M 188 36 L 200 44 L 188 52"
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="huds-motion-stroke"
                    />

                    {/* Second flip-flop box */}
                    <rect
                      x="208"
                      y="16"
                      width="96"
                      height="96"
                      rx="5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      className="huds-motion-stroke text-[var(--text-primary)]"
                    />
                    <text
                      x="220"
                      y="46"
                      fontSize="16"
                      fontWeight="700"
                      fill="currentColor"
                      className="font-comic-note text-[var(--text-primary)]"
                    >
                      J2
                    </text>
                    <text
                      x="220"
                      y="96"
                      fontSize="16"
                      fontWeight="700"
                      fill="currentColor"
                      className="font-comic-note text-[var(--text-primary)]"
                    >
                      K2
                    </text>
                  </svg>

                  {/* Floating Comic Sans mini table card */}
                  <div className="huds-motion-float hidden sm:block absolute right-4 top-4 w-[142px] rounded-[11px] bg-[var(--bg-elevated)] border-2 border-[var(--border-control)] shadow-sm p-2 font-comic-note text-[11px]">
                    <div className="grid grid-cols-3 gap-1 border-b border-dashed border-[var(--border-control)] pb-1 font-bold text-[var(--accent)]">
                      <span>J</span>
                      <span>K</span>
                      <span>Q+</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 pt-1 text-[var(--text-primary)]">
                      <span>0</span>
                      <span>0</span>
                      <span>Tetap</span>
                      <span>1</span>
                      <span>1</span>
                      <span>Toggle</span>
                    </div>
                  </div>
                </div>
              )}

              {showcase === 'multiplayer' && (
                <div className="relative h-full">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      Diskusi Kelompok · Arsitektur Sistem
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Live · 2 aktif
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 max-w-[360px]">
                    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/90 p-3">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Tugas Hari Ini
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                        ✓ Rangkum materi bab 4
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        ✓ Gambar alur diagram
                      </p>
                    </div>
                    <div className="rounded-[12px] border border-dashed border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 p-3 font-comic-note">
                      <p className="text-xs font-bold text-[var(--accent)]">
                        Coretan bareng
                      </p>
                      <p className="text-[11px] text-[var(--text-primary)] mt-1">
                        Semua tab & browser langsung ikut berubah.
                      </p>
                    </div>
                  </div>

                  {/* Animated Multiplayer Cursor A */}
                  <div
                    aria-hidden="true"
                    className="huds-motion-cursor-a pointer-events-none absolute left-0 top-10 flex items-start gap-1"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="#D97706">
                      <path d="M5 3l14 8-6.5 1.8L10 19 5 3Z" />
                    </svg>
                    <span className="px-2 py-0.5 rounded-full bg-[#D97706] text-white text-[10px] font-semibold shadow-xs">
                      Hudi
                    </span>
                  </div>

                  {/* Animated Multiplayer Cursor B */}
                  <div
                    aria-hidden="true"
                    className="huds-motion-cursor-b pointer-events-none absolute left-0 top-6 flex items-start gap-1"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="#2563EB">
                      <path d="M5 3l14 8-6.5 1.8L10 19 5 3Z" />
                    </svg>
                    <span className="px-2 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold shadow-xs">
                      Raka
                    </span>
                  </div>
                </div>
              )}

              {showcase === 'encrypted' && (
                <div className="relative h-full flex flex-col justify-center gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div className="rounded-[13px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
                      <p className="text-[11px] font-semibold text-[var(--accent)] mb-1">
                        Di Layar Kamu
                      </p>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        Catatan Pribadi · Riset
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        Ide proyek, daftar tugas, dan sketsa tampil normal saat kamu login.
                      </p>
                    </div>

                    <div className="huds-motion-float rounded-[13px] bg-[var(--bg-sidebar)] border border-[var(--border-control)] p-3.5 font-mono">
                      <p className="text-[11px] font-sans font-semibold text-[var(--text-secondary)] mb-1">
                        Tersimpan di Database
                      </p>
                      <p className="text-[11px] text-[var(--accent)] break-all leading-relaxed">
                        enc:v1:9kR2mQx:7aP0zL:c48f19e0b2a7d91c...
                      </p>
                      <p className="text-[10px] font-sans text-[var(--text-secondary)] mt-1.5">
                        Kunci unik per akun (HKDF + AES-256-GCM) · RLS aktif.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quiet Editorial Feature Strip (zero bloated SaaS cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-[var(--border-subtle)]">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <ShieldLockIcon size={14} className="text-[var(--accent)]" />
                <span>Privat di Database</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Judul, folder, dan isi catatan dienkripsi AES-256-GCM per akun sebelum masuk database.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <UsersIcon size={14} className="text-[var(--accent)]" />
                <span>Sync & Multiplayer</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Buka di banyak browser atau bagikan link agar teman ikut coret dan mengetik realtime.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <PdfIcon size={14} className="text-[var(--accent)]" />
                <span>Ekspor PDF Tajam</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Simpan catatan lengkap dengan stabilo, pilihan font, tabel, gambar, dan coretan ke PDF.
              </p>
            </div>
          </div>
        </section>

        {/* Right Stage (5 cols): Library Index Auth Card */}
        <section className="lg:col-span-5">
          <div className="w-full max-w-[430px] mx-auto lg:ml-auto rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-6 sm:p-7">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  {authTab === 'login' ? 'Masuk ke HudsNotes' : 'Buat Akun Baru'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {authTab === 'login'
                    ? 'Lanjutkan catatanmu di perangkat mana saja.'
                    : 'Ruang catatan pribadi terenkripsi, gratis dipakai.'}
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Pilih masuk atau daftar akun"
              className="grid grid-cols-2 gap-1 p-1 rounded-[11px] bg-[var(--bg-muted)] mb-5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'login'}
                onClick={() => {
                  setAuthTab('login');
                  setError(null);
                  setInfoNotice(null);
                }}
                className={`min-h-[38px] rounded-[8px] text-xs font-semibold transition-colors ${
                  authTab === 'login'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'register'}
                onClick={() => {
                  setAuthTab('register');
                  setError(null);
                  setInfoNotice(null);
                }}
                className={`min-h-[38px] rounded-[8px] text-xs font-semibold transition-colors ${
                  authTab === 'register'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Daftar Akun
              </button>
            </div>

            {/* Google OAuth Button (Sign In & Sign Up) */}
            <button
              type="button"
              disabled={oauthLoading || submitting}
              onClick={() => void handleGoogleAuth()}
              className="w-full min-h-[44px] px-4 rounded-[11px] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] disabled:opacity-60 border border-[var(--border-control)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2.5 transition-colors mb-4"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>
                {oauthLoading
                  ? 'Mengarahkan ke Google...'
                  : authTab === 'register'
                    ? 'Daftar dengan Google'
                    : 'Lanjutkan dengan Google'}
              </span>
            </button>

            <div className="relative flex items-center justify-center mb-4">
              <span aria-hidden="true" className="w-full border-t border-[var(--border-subtle)]" />
              <span className="px-2.5 text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--bg-elevated)] shrink-0">
                atau dengan email
              </span>
              <span aria-hidden="true" className="w-full border-t border-[var(--border-subtle)]" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              {authTab === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Nama Panggilan
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={50}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Contoh: Hudi"
                    className="w-full min-h-[44px] px-3.5 rounded-[11px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="nama@email.com"
                  className="w-full min-h-[44px] px-3.5 rounded-[11px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      authTab === 'register' ? 'new-password' : 'current-password'
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={
                      authTab === 'register'
                        ? 'Minimal 8 karakter'
                        : 'Masukkan password akun'
                    }
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'auth-error' : undefined}
                    className="w-full min-h-[44px] pl-3.5 pr-11 rounded-[11px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Sembunyikan password' : 'Tampilkan password'
                    }
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  id="auth-error"
                  role="alert"
                  className="rounded-[10px] bg-[var(--danger-soft)] border border-[var(--danger)]/25 px-3 py-2 text-xs text-[var(--danger)] font-medium"
                >
                  {error}
                </div>
              )}

              {infoNotice && (
                <div
                  role="status"
                  className="rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-3 py-2 text-xs text-[var(--accent)] font-medium"
                >
                  {infoNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-[11px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--text-on-accent)] text-sm font-semibold active:scale-[0.99] transition-all"
              >
                {submitting
                  ? authTab === 'register'
                    ? 'Membuat akun...'
                    : 'Memverifikasi...'
                  : authTab === 'register'
                    ? 'Buat Akun Gratis'
                    : 'Masuk ke Ruang Catatan'}
              </button>
            </form>

            <p className="mt-5 text-[11px] text-[var(--text-secondary)] text-center leading-relaxed">
              Setiap akun memiliki ruang terpisah dengan enkripsi AES-256-GCM di server dan isolasi Row Level Security.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
