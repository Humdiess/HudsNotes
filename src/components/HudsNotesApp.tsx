'use client';

import { useCallback, useState } from 'react';
import type {
  FolderRecord,
  NoteListItem,
  NoteRecord,
  PaginatedNotesResponse,
} from '@/types/note';
import { LockScreen } from '@/components/LockScreen';
import { NotesWorkspace } from '@/components/NotesWorkspace';

interface HudsNotesAppProps {
  initialAuthenticated: boolean;
  initialNotes: NoteListItem[];
  initialFolders: FolderRecord[];
  initialActiveNote: NoteRecord | null;
  initialStorageMode: 'supabase' | 'local';
}

export function HudsNotesApp({
  initialAuthenticated,
  initialNotes,
  initialFolders,
  initialActiveNote,
  initialStorageMode,
}: HudsNotesAppProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [notes, setNotes] = useState<NoteListItem[]>(initialNotes);
  const [folders, setFolders] = useState<FolderRecord[]>(initialFolders);
  const [activeNote, setActiveNote] = useState<NoteRecord | null>(
    initialActiveNote
  );
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>(
    initialStorageMode
  );
  const [isHydratingAfterUnlock, setIsHydratingAfterUnlock] = useState(false);

  const handleUnlocked = useCallback(async (mode: 'supabase' | 'local') => {
    setStorageMode(mode);
    setIsHydratingAfterUnlock(true);
    try {
      const [listRes, folderRes] = await Promise.all([
        fetch('/api/notes?filter=all&pageSize=80'),
        fetch('/api/folders'),
      ]);

      if (folderRes.ok) {
        const folderPayload = (await folderRes.json()) as { data?: FolderRecord[] };
        setFolders(folderPayload.data ?? []);
      }

      if (listRes.ok) {
        const listData = (await listRes.json()) as PaginatedNotesResponse;
        setNotes(listData.data);
        setStorageMode(listData.storageMode);
        if (listData.data[0]) {
          const noteRes = await fetch(`/api/notes/${listData.data[0].id}`);
          if (noteRes.ok) {
            const notePayload = (await noteRes.json()) as { data?: NoteRecord };
            setActiveNote(notePayload.data ?? null);
          }
        } else {
          setActiveNote(null);
        }
      }
      setAuthenticated(true);
    } finally {
      setIsHydratingAfterUnlock(false);
    }
  }, []);

  const handleLocked = useCallback(() => {
    setAuthenticated(false);
    setNotes([]);
    setFolders([]);
    setActiveNote(null);
  }, []);

  if (isHydratingAfterUnlock) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm"
        role="status"
        aria-busy="true"
      >
        Menyiapkan catatan...
      </main>
    );
  }

  if (!authenticated) {
    return <LockScreen onUnlocked={(mode) => void handleUnlocked(mode)} />;
  }

  return (
    <NotesWorkspace
      initialNotes={notes}
      initialFolders={folders}
      initialActiveNote={activeNote}
      initialStorageMode={storageMode}
      onLocked={handleLocked}
    />
  );
}
