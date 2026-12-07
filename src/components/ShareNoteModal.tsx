'use client';

import { useState } from 'react';
import type { NoteRecord, SharePermission } from '@/types/note';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  LockIcon,
  ShareIcon,
  UsersIcon,
} from '@/components/icons/Icons';

interface ShareNoteModalProps {
  note: NoteRecord;
  onUpdated: (updated: NoteRecord) => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'neutral' | 'error') => void;
}

const PERMISSION_OPTIONS: Array<{
  id: SharePermission;
  title: string;
  desc: string;
}> = [
  {
    id: 'private',
    title: 'Privat',
    desc: 'Hanya kamu yang bisa membuka catatan ini.',
  },
  {
    id: 'view',
    title: 'Bisa Lihat (Baca & PDF)',
    desc: 'Siapa saja dengan link bisa membaca dan ekspor PDF.',
  },
  {
    id: 'edit',
    title: 'Edit Bareng (Multiplayer)',
    desc: 'Siapa saja dengan link bisa mengetik & mencoret bersama secara realtime.',
  },
];

export function ShareNoteModal({
  note,
  onUpdated,
  onClose,
  onNotify,
}: ShareNoteModalProps) {
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined' && note.shareToken
      ? `${window.location.origin}/s/${note.shareToken}`
      : note.shareToken
        ? `/s/${note.shareToken}`
        : '';

  async function applyShare(
    permission: SharePermission,
    regenerateToken = false
  ) {
    setSaving(true);
    try {
      const res = await fetch(`/api/notes/${note.id}/share`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permission, regenerateToken }),
      });
      const payload = (await res.json()) as {
        data?: NoteRecord;
        error?: { message?: string };
      };
      if (!res.ok || !payload.data) {
        onNotify(
          payload.error?.message || 'Gagal memperbarui pengaturan bagikan.',
          'error'
        );
        return;
      }
      onUpdated(payload.data);
      if (regenerateToken) {
        onNotify('Link bagikan baru dibuat (link lama dinonaktifkan)');
      } else if (permission === 'private') {
        onNotify('Catatan dikembalikan ke Privat');
      } else if (permission === 'edit') {
        onNotify('Mode Edit Bareng (Multiplayer) aktif');
      } else {
        onNotify('Link Lihat Saja aktif');
      }
    } catch {
      onNotify('Gagal terhubung ke server.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('Link bagikan disalin');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Salin link secara manual dari kotak URL.', 'error');
    }
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/35 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0">
              <ShareIcon size={17} />
            </span>
            <div>
              <h2
                id="share-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Bagikan & Multiplayer
              </h2>
              <p className="text-xs text-[var(--text-secondary)] truncate max-w-[280px]">
                {note.title.trim() || 'Catatan tanpa judul'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog bagikan"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Permission Options */}
        <div className="space-y-2" role="radiogroup" aria-label="Izin akses catatan">
          {PERMISSION_OPTIONS.map((opt) => {
            const active = note.sharePermission === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                role="radio"
                aria-checked={active}
                onClick={() => void applyShare(opt.id, false)}
                className={`w-full text-left p-3 rounded-[12px] border transition-colors flex items-start gap-2.5 ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70'
                    : 'border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="mt-0.5 text-[var(--accent)] shrink-0">
                  {opt.id === 'private' ? (
                    <LockIcon size={15} />
                  ) : opt.id === 'edit' ? (
                    <UsersIcon size={15} />
                  ) : (
                    <ShareIcon size={15} />
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-semibold text-[var(--text-primary)]">
                    {opt.title}
                  </span>
                  <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {opt.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Share URL Box */}
        {note.sharePermission !== 'private' && shareUrl && (
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <label
              htmlFor="share-link-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Link Kolaborasi
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="share-link-input"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 h-10 px-3 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-xs font-mono text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-xs font-semibold shrink-0"
              >
                {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Buka di tab baru
              </a>
              <button
                type="button"
                disabled={saving}
                onClick={() => void applyShare(note.sharePermission, true)}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
              >
                Buat ulang link
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
