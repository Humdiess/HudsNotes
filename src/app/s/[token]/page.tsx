import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { getNoteByShareToken, getStorageMode } from '@/lib/storage';
import { ShareTokenSchema } from '@/lib/validation';
import { SharedNoteClient } from '@/components/SharedNoteClient';

export const dynamic = 'force-dynamic';

interface SharedPageProps {
  params: Promise<{ token: string }>;
}

export default async function SharedNotePage({ params }: SharedPageProps) {
  const { token } = await params;

  if (!ShareTokenSchema.safeParse(token).success) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-6">
        <div className="max-w-[400px] text-center space-y-3 rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-6">
          <h1 className="text-lg font-bold">Link catatan tidak valid</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Pastikan link yang kamu buka sudah benar atau minta pemilik catatan mengirim link baru.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-[10px] bg-[var(--accent)] text-[var(--text-on-accent)] text-sm font-semibold"
          >
            Buka HudsNotes
          </Link>
        </div>
      </main>
    );
  }

  const [note, currentUser] = await Promise.all([
    getNoteByShareToken(token).catch((err) => {
      console.error(
        '[HudsNotes] Shared page load error:',
        err instanceof Error ? err.message : 'unknown'
      );
      return null;
    }),
    getCurrentUser(),
  ]);

  if (!note) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-6">
        <div className="max-w-[400px] text-center space-y-3 rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-6">
          <h1 className="text-lg font-bold">Catatan tidak tersedia</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Catatan ini mungkin sudah diubah ke Privat atau dihapus oleh pemiliknya.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-[10px] bg-[var(--accent)] text-[var(--text-on-accent)] text-sm font-semibold"
          >
            Buat Catatanmu Sendiri
          </Link>
        </div>
      </main>
    );
  }

  return (
    <SharedNoteClient
      initialNote={{ ...note, userId: undefined }}
      shareToken={token}
      currentUser={currentUser}
      storageMode={getStorageMode()}
    />
  );
}
