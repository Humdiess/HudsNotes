'use client';

import { useCallback, useState } from 'react';
import type {
  AuthUser,
  FolderRecord,
  NoteListItem,
  NoteRecord,
  PaginatedNotesResponse,
} from '@/types/note';
import { LandingAuthPage } from '@/components/LandingAuthPage';
import { NotesWorkspace } from '@/components/NotesWorkspace';

interface HudsNotesAppProps {
  initialUser: AuthUser | null;
  initialNotes: NoteListItem[];
  initialFolders: FolderRecord[];
  initialActiveNote: NoteRecord | null;
  initialStorageMode: 'supabase' | 'local';
  initialLegacyCount: { notes: number; folders: number };
}

export function HudsNotesApp({
  initialUser,
  initialNotes,
  initialFolders,
  initialActiveNote,
  initialStorageMode,
  initialLegacyCount,
}: HudsNotesAppProps) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [notes, setNotes] = useState<NoteListItem[]>(initialNotes);
  const [folders, setFolders] = useState<FolderRecord[]>(initialFolders);
  const [activeNote, setActiveNote] = useState<NoteRecord | null>(
    initialActiveNote
  );
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>(
    initialStorageMode
  );
  const [legacyCount, setLegacyCount] = useState(initialLegacyCount);
  const [isHydratingAfterLogin, setIsHydratingAfterLogin] = useState(false);

  const handleAuthenticated = useCallback(
    async (payload: {
      user: AuthUser;
      storageMode: 'supabase' | 'local';
      legacyCount: { notes: number; folders: number };
    }) => {
      setStorageMode(payload.storageMode);
      setLegacyCount(payload.legacyCount);
      setIsHydratingAfterLogin(true);
      try {
        const [listRes, folderRes] = await Promise.all([
          fetch('/api/notes?filter=all&pageSize=80'),
          fetch('/api/folders'),
        ]);

        if (folderRes.ok) {
          const folderPayload = (await folderRes.json()) as {
            data?: FolderRecord[];
          };
          setFolders(folderPayload.data ?? []);
        }

        if (listRes.ok) {
          const listData = (await listRes.json()) as PaginatedNotesResponse;
          setNotes(listData.data);
          setStorageMode(listData.storageMode);
          if (listData.data[0]) {
            const noteRes = await fetch(`/api/notes/${listData.data[0].id}`);
            if (noteRes.ok) {
              const notePayload = (await noteRes.json()) as {
                data?: NoteRecord;
              };
              setActiveNote(notePayload.data ?? null);
            }
          } else {
            setActiveNote(null);
          }
        }
        setUser(payload.user);
      } finally {
        setIsHydratingAfterLogin(false);
      }
    },
    []
  );

  const handleSignedOut = useCallback(() => {
    setUser(null);
    setNotes([]);
    setFolders([]);
    setActiveNote(null);
    setLegacyCount({ notes: 0, folders: 0 });
  }, []);

  if (isHydratingAfterLogin) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-dvh flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm"
        role="status"
        aria-busy="true"
      >
        Menyiapkan ruang catatan terenkripsi...
      </main>
    );
  }

  if (!user) {
    return (
      <LandingAuthPage
        storageMode={storageMode}
        onAuthenticated={(payload) => void handleAuthenticated(payload)}
      />
    );
  }

  return (
    <NotesWorkspace
      user={user}
      initialNotes={notes}
      initialFolders={folders}
      initialActiveNote={activeNote}
      initialStorageMode={storageMode}
      initialLegacyCount={legacyCount}
      onLocked={handleSignedOut}
    />
  );
}
