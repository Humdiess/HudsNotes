'use client';

import { useState } from 'react';
import { CloseIcon, ShieldLockIcon } from '@/components/icons/Icons';

interface ClaimLegacyModalProps {
  legacyCount: { notes: number; folders: number };
  onClaimed: (result: { claimedNotes: number; claimedFolders: number }) => void;
  onClose: () => void;
}

export function ClaimLegacyModal({
  legacyCount,
  onClaimed,
  onClose,
}: ClaimLegacyModalProps) {
  const [vaultPassword, setVaultPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vaultPassword) {
      setError('Masukkan password vault catatan lama terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/claim-legacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vaultPassword }),
      });
      const payload = (await res.json()) as {
        data?: { claimedNotes: number; claimedFolders: number };
        error?: { message?: string };
      };
      if (!res.ok || !payload.data) {
        setError(payload.error?.message || 'Password catatan lama salah.');
        return;
      }
      onClaimed(payload.data);
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/35 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-legacy-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[420px] rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0">
              <ShieldLockIcon size={17} />
            </span>
            <div>
              <h2
                id="claim-legacy-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Klaim Catatan Lama
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Ditemukan {legacyCount.notes} catatan & {legacyCount.folders} folder lama.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog klaim catatan lama"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Masukkan password vault lama kamu untuk memindahkan dan mengenkripsi semua catatan lama ke akunmu sekarang.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label
              htmlFor="legacy-vault-password"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Password Vault Lama
            </label>
            <input
              id="legacy-vault-password"
              type="password"
              autoFocus
              value={vaultPassword}
              onChange={(e) => {
                setVaultPassword(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Masukkan password vault lama"
              className="w-full min-h-[42px] px-3 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)] font-medium">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3.5 rounded-[9px] border border-[var(--border-control)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Nanti saja
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[38px] px-4 rounded-[9px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--text-on-accent)] text-xs font-semibold"
            >
              {submitting ? 'Memindahkan...' : 'Klaim & Enkripsi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
