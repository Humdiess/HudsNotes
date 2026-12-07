import { getCurrentUser } from '@/lib/auth';
import {
  countLegacyUnclaimedRecords,
  getNoteById,
  getStorageMode,
  listFolders,
  listNotes,
} from '@/lib/storage';
import { HudsNotesApp } from '@/components/HudsNotesApp';
import type { FolderRecord, NoteListItem, NoteRecord } from '@/types/note';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getCurrentUser();
  const storageMode = getStorageMode();

  if (!user) {
    return (
      <HudsNotesApp
        initialUser={null}
        initialNotes={[]}
        initialFolders={[]}
        initialActiveNote={null}
        initialStorageMode={storageMode}
        initialLegacyCount={{ notes: 0, folders: 0 }}
      />
    );
  }

  let initialNotes: NoteListItem[] = [];
  let initialFolders: FolderRecord[] = [];
  let firstNote: NoteRecord | null = null;
  let resolvedStorageMode: 'supabase' | 'local' = storageMode;
  let legacyCount = { notes: 0, folders: 0 };

  try {
    const [list, folders, legacy] = await Promise.all([
      listNotes(user.id, {
        filter: 'all',
        folderId: '',
        q: '',
        tag: '',
        page: 1,
        pageSize: 80,
      }),
      listFolders(user.id),
      countLegacyUnclaimedRecords(),
    ]);
    initialNotes = list.data;
    initialFolders = folders;
    resolvedStorageMode = list.storageMode;
    legacyCount = legacy;
    firstNote = list.data[0]
      ? await getNoteById(user.id, list.data[0].id)
      : null;
  } catch (err) {
    console.error(
      '[HudsNotes] Initial load failed:',
      err instanceof Error ? err.message : 'unknown'
    );
  }

  return (
    <HudsNotesApp
      initialUser={user}
      initialNotes={initialNotes}
      initialFolders={initialFolders}
      initialActiveNote={firstNote}
      initialStorageMode={resolvedStorageMode}
      initialLegacyCount={legacyCount}
    />
  );
}
