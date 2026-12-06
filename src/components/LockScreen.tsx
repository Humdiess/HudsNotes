'use client';

import { useEffect, useRef, useState } from 'react';
import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MoonIcon,
  SunIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

interface LockScreenProps {
  onUnlocked: (storageMode: 'supabase' | 'local') => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const { theme, toggleTheme } = useTheme();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMessage('Masukkan password terlebih dahulu.');
      inputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const payload = (await res.json()) as {
        authenticated?: boolean;
        storageMode?: 'supabase' | 'local';
        error?: { message?: string };
      };

      if (!res.ok || !payload.authenticated) {
        setErrorMessage(
          payload.error?.message || 'Password salah. Periksa kembali lalu coba lagi.'
        );
        setPassword('');
        inputRef.current?.focus();
        return;
      }

      onUnlocked(payload.storageMode ?? 'local');
    } catch {
      setErrorMessage('Koneksi ke server terganggu. Coba lagi sebentar.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="flex items-center justify-end px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Aktifkan mode malam' : 'Aktifkan mode kertas'}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-[10px] text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-[0.98] transition-colors"
        >
          {theme === 'light' ? <MoonIcon size={17} /> : <SunIcon size={17} />}
          <span>{theme === 'light' ? 'Mode malam' : 'Mode kertas'}</span>
        </button>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 flex items-center justify-center px-4 pb-16"
      >
        <section
          aria-labelledby="unlock-heading"
          className="w-full max-w-[390px] rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-6 sm:p-8 shadow-[var(--shadow-float)]"
        >
          <div className="flex items-center gap-3 mb-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hudsnotes-icon.png"
              alt="Ikon HudsNotes"
              width={44}
              height={44}
              className="w-11 h-11 rounded-[12px] shrink-0"
            />
            <div>
              <h1
                id="unlock-heading"
                className="text-xl font-semibold tracking-[-0.02em] leading-tight"
              >
                HudsNotes
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                Ruang catatan pribadi
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="vault-password"
                className="block text-sm font-medium text-[var(--text-primary)] mb-1.5"
              >
                Password masuk
              </label>
              <div className="relative">
                <input
                  ref={inputRef}
                  id="vault-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  aria-invalid={errorMessage ? 'true' : 'false'}
                  aria-describedby={errorMessage ? 'vault-error' : 'vault-hint'}
                  placeholder="Masukkan password..."
                  className="w-full min-h-[46px] pl-3.5 pr-12 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
              {errorMessage ? (
                <p
                  id="vault-error"
                  role="alert"
                  className="mt-2 text-sm font-medium text-[var(--danger)] flex items-start gap-1.5"
                >
                  <LockIcon size={16} className="shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </p>
              ) : (
                <p
                  id="vault-hint"
                  className="mt-2 text-xs text-[var(--text-secondary)] leading-relaxed"
                >
                  Cukup masuk sekali. Sesi bertahan 1 tahun di browser ini sampai kamu kunci manual.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[46px] px-4 rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] font-semibold text-sm active:scale-[0.99] transition-colors disabled:opacity-60"
            >
              {isSubmitting ? 'Memeriksa...' : 'Buka Catatan'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
