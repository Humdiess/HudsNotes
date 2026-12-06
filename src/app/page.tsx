import { isAuthenticated } from '@/lib/auth';
import { getNoteById, getStorageMode, listFolders, listNotes } from '@/lib/storage';
import { HudsNotesApp } from '@/components/HudsNotesApp';
import type { FolderRecord, NoteListItem, NoteRecord } from '@/types/note';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const authenticated = await isAuthenticated();
  const storageMode = getStorageMode();

  if (!authenticated) {
    return (
      <HudsNotesApp
        initialAuthenticated={false}
        initialNotes={[]}
        initialFolders={[]}
        initialActiveNote={null}
        initialStorageMode={storageMode}
      />
    );
  }

  let initialNotes: NoteListItem[] = [];
  let initialFolders: FolderRecord[] = [];
  let firstNote: NoteRecord | null = null;
  let resolvedStorageMode: 'supabase' | 'local' = storageMode;

  try {
    const [list, folders] = await Promise.all([
      listNotes({
        filter: 'all',
        folderId: '',
        q: '',
        tag: '',
        page: 1,
        pageSize: 80,
      }),
      listFolders(),
    ]);
    initialNotes = list.data;
    initialFolders = folders;
    resolvedStorageMode = list.storageMode;
    firstNote = list.data[0] ? await getNoteById(list.data[0].id) : null;
  } catch (err) {
    console.error(
      '[HudsNotes] Initial Supabase load failed:',
      err instanceof Error ? err.message : 'unknown'
    );
  }

  return (
    <HudsNotesApp
      initialAuthenticated={true}
      initialNotes={initialNotes}
      initialFolders={initialFolders}
      initialActiveNote={firstNote}
      initialStorageMode={resolvedStorageMode}
    />
  );
}
