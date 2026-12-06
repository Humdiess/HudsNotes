import 'server-only';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cookies } from 'next/headers';
import {
  createClient as createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/utils/supabase/server';
import type {
  FolderRecord,
  NoteContentDoc,
  NoteListItem,
  NoteRecord,
  PaginatedNotesResponse,
  TableStyle,
} from '@/types/note';
import {
  DEFAULT_EMPTY_DOC,
  extractDocSignals,
  makeExcerpt,
  type VerifiedImageFormat,
} from '@/lib/validation';

const DATA_DIR =
  process.env.HUDSNOTES_DATA_DIR || path.join(process.cwd(), '.data');
const LOCAL_DB_FILE = path.join(DATA_DIR, 'hudsnotes.json');
const LOCAL_UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

interface SupabaseFolderRow {
  id: string;
  parent_id?: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

interface SupabaseNoteRow {
  id: string;
  folder_id?: string | null;
  title: string;
  content: NoteContentDoc;
  plain_text: string;
  tags: string[];
  is_pinned: boolean;
  is_trashed: boolean;
  has_sketch: boolean;
  has_image: boolean;
  table_style: TableStyle;
  created_at: string;
  updated_at: string;
}

interface LocalStoreData {
  folders: FolderRecord[];
  notes: NoteRecord[];
}

export function getStorageMode(): 'supabase' | 'local' {
  if (process.env.HUDSNOTES_FORCE_LOCAL === '1') return 'local';
  return isSupabaseConfigured() ? 'supabase' : 'local';
}

async function getSupabaseClient() {
  if (process.env.HUDSNOTES_FORCE_LOCAL === '1') return null;
  if (isSupabaseConfigured()) {
    const cookieStore = await cookies();
    return createSupabaseServerClient(cookieStore);
  }
  // Never silently use ephemeral local storage on Vercel production
  if (process.env.VERCEL === '1') {
    throw new Error(
      'Supabase wajib dikonfigurasi di produksi: isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY di Vercel Environment Variables.'
    );
  }
  return null;
}

function mapSupabaseNote(row: SupabaseNoteRow): NoteRecord {
  return {
    id: row.id,
    folderId: row.folder_id ?? null,
    title: row.title ?? '',
    content: row.content ?? DEFAULT_EMPTY_DOC,
    plainText: row.plain_text ?? '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    isPinned: Boolean(row.is_pinned),
    isTrashed: Boolean(row.is_trashed),
    hasSketch: Boolean(row.has_sketch),
    hasImage: Boolean(row.has_image),
    tableStyle: row.table_style === 'clean' ? 'clean' : 'comic',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toListItem(note: NoteRecord): NoteListItem {
  return {
    id: note.id,
    folderId: note.folderId ?? null,
    title: note.title,
    excerpt: makeExcerpt(note.plainText, note.hasSketch, note.hasImage),
    tags: note.tags,
    isPinned: note.isPinned,
    isTrashed: note.isTrashed,
    hasSketch: note.hasSketch,
    hasImage: note.hasImage,
    tableStyle: note.tableStyle,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

async function readLocalStore(): Promise<LocalStoreData> {
  try {
    const raw = await fs.readFile(LOCAL_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      folders?: FolderRecord[];
      notes?: NoteRecord[];
    };
    return {
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.map((f) => ({ ...f, parentId: f.parentId ?? null }))
        : [],
      notes: Array.isArray(parsed.notes)
        ? parsed.notes.map((n) => ({ ...n, folderId: n.folderId ?? null }))
        : [],
    };
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { folders: [], notes: [] };
    }
    throw err;
  }
}

async function writeLocalStore(store: LocalStoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const serialized = JSON.stringify(store, null, 2);
  const tempPath = `${LOCAL_DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.writeFile(tempPath, serialized, 'utf8');
    await fs.rename(tempPath, LOCAL_DB_FILE);
  } catch {
    await fs.unlink(tempPath).catch(() => {});
    await fs.writeFile(LOCAL_DB_FILE, serialized, 'utf8');
  }
}

/* ==================== FOLDERS ==================== */

export async function listFolders(): Promise<FolderRecord[]> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const [{ data: folderRows, error: folderErr }, { data: noteRows }] =
      await Promise.all([
        supabase
          .from('folders')
          .select('*')
          .order('name', { ascending: true }),
        supabase
          .from('notes')
          .select('folder_id')
          .eq('is_trashed', false)
          .not('folder_id', 'is', null),
      ]);

    if (folderErr) {
      throw new Error(`Supabase list folders failed: ${folderErr.message}`);
    }

    const counts = new Map<string, number>();
    for (const row of (noteRows ?? []) as Array<{ folder_id: string | null }>) {
      if (row.folder_id) {
        counts.set(row.folder_id, (counts.get(row.folder_id) ?? 0) + 1);
      }
    }

    return ((folderRows ?? []) as SupabaseFolderRow[]).map((f) => ({
      id: f.id,
      parentId: f.parent_id ?? null,
      name: f.name,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
      noteCount: counts.get(f.id) ?? 0,
    }));
  }

  const store = await readLocalStore();
  const counts = new Map<string, number>();
  for (const n of store.notes) {
    if (!n.isTrashed && n.folderId) {
      counts.set(n.folderId, (counts.get(n.folderId) ?? 0) + 1);
    }
  }

  return [...store.folders]
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
    .map((f) => ({
      ...f,
      parentId: f.parentId ?? null,
      noteCount: counts.get(f.id) ?? 0,
    }));
}

export async function createFolder(
  name: string,
  parentId: string | null = null
): Promise<FolderRecord> {
  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();
  if (supabase) {
    const insertRow: Record<string, unknown> = {
      name,
      created_at: now,
      updated_at: now,
    };
    if (parentId !== null) {
      insertRow.parent_id = parentId;
    }
    const { data, error } = await supabase
      .from('folders')
      .insert(insertRow)
      .select('*')
      .single();

    if (error) throw new Error(`Supabase create folder failed: ${error.message}`);
    const row = data as SupabaseFolderRow;
    return {
      id: row.id,
      parentId: row.parent_id ?? null,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      noteCount: 0,
    };
  }

  const store = await readLocalStore();
  const validParent =
    parentId && store.folders.some((f) => f.id === parentId) ? parentId : null;
  const folder: FolderRecord = {
    id: crypto.randomUUID(),
    parentId: validParent,
    name,
    createdAt: now,
    updatedAt: now,
    noteCount: 0,
  };
  store.folders.push(folder);
  await writeLocalStore(store);
  return folder;
}

function wouldCreateFolderCycle(
  folders: Array<{ id: string; parentId: string | null }>,
  folderId: string,
  targetParentId: string | null
): boolean {
  if (!targetParentId) return false;
  if (targetParentId === folderId) return true;
  const byId = new Map(folders.map((f) => [f.id, f.parentId]));
  let cursor: string | null | undefined = targetParentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === folderId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = byId.get(cursor) ?? null;
  }
  return false;
}

export async function updateFolder(
  id: string,
  patch: { name?: string; parentId?: string | null }
): Promise<{ folder: FolderRecord | null; cycleError?: boolean }> {
  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();

  if (supabase) {
    if (patch.parentId !== undefined) {
      const { data: allRows, error: listErr } = await supabase
        .from('folders')
        .select('id, parent_id');
      if (listErr) {
        throw new Error(`Supabase folder check failed: ${listErr.message}`);
      }
      const normalized = ((allRows ?? []) as Array<{ id: string; parent_id: string | null }>).map(
        (r) => ({ id: r.id, parentId: r.parent_id ?? null })
      );
      if (wouldCreateFolderCycle(normalized, id, patch.parentId)) {
        return { folder: null, cycleError: true };
      }
    }

    const updatePayload: Record<string, unknown> = { updated_at: now };
    if (patch.name !== undefined) updatePayload.name = patch.name;
    if (patch.parentId !== undefined) updatePayload.parent_id = patch.parentId;

    const { data, error } = await supabase
      .from('folders')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw new Error(`Supabase update folder failed: ${error.message}`);
    if (!data) return { folder: null };
    const row = data as SupabaseFolderRow;
    return {
      folder: {
        id: row.id,
        parentId: row.parent_id ?? null,
        name: row.name,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    };
  }

  const store = await readLocalStore();
  const idx = store.folders.findIndex((f) => f.id === id);
  if (idx === -1) return { folder: null };

  if (patch.parentId !== undefined) {
    if (wouldCreateFolderCycle(store.folders, id, patch.parentId)) {
      return { folder: null, cycleError: true };
    }
  }

  store.folders[idx] = {
    ...store.folders[idx],
    name: patch.name !== undefined ? patch.name : store.folders[idx].name,
    parentId:
      patch.parentId !== undefined ? patch.parentId : store.folders[idx].parentId,
    updatedAt: now,
  };
  await writeLocalStore(store);
  return { folder: store.folders[idx] };
}

export async function deleteFolder(id: string): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    // ON DELETE SET NULL safely preserves all child folders and notes
    const { error } = await supabase.from('folders').delete().eq('id', id);
    if (error) throw new Error(`Supabase delete folder failed: ${error.message}`);
    return true;
  }

  const store = await readLocalStore();
  const target = store.folders.find((f) => f.id === id);
  if (!target) return false;
  const fallbackParent = target.parentId ?? null;
  store.folders = store.folders
    .filter((f) => f.id !== id)
    .map((f) => (f.parentId === id ? { ...f, parentId: fallbackParent } : f));
  store.notes = store.notes.map((n) =>
    n.folderId === id ? { ...n, folderId: null } : n
  );
  await writeLocalStore(store);
  return true;
}

/* ==================== NOTES ==================== */

export interface ListNotesParams {
  filter: 'all' | 'pinned' | 'sketch' | 'trash';
  folderId?: string;
  q: string;
  tag: string;
  page: number;
  pageSize: number;
}

export async function listNotes(
  params: ListNotesParams
): Promise<PaginatedNotesResponse> {
  const { filter, folderId = '', q, tag, page, pageSize } = params;
  const supabase = await getSupabaseClient();

  if (supabase) {
    let query = supabase
      .from('notes')
      .select('*', { count: 'exact' })
      .eq('is_trashed', filter === 'trash');

    if (filter === 'pinned') {
      query = query.eq('is_pinned', true);
    } else if (filter === 'sketch') {
      query = query.eq('has_sketch', true);
    }

    if (folderId && filter !== 'trash') {
      if (folderId === 'unfiled') {
        query = query.is('folder_id', null);
      } else {
        query = query.eq('folder_id', folderId);
      }
    }

    if (tag) {
      query = query.contains('tags', [tag.toLowerCase()]);
    }

    if (q.trim()) {
      const escaped = q.trim().replace(/[%_,]/g, '');
      if (escaped) {
        query = query.or(`title.ilike.%${escaped}%,plain_text.ilike.%${escaped}%`);
      }
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, count, error } = await query
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    const totalItems = count ?? 0;
    const items = (data as SupabaseNoteRow[]).map((row) =>
      toListItem(mapSupabaseNote(row))
    );

    return {
      data: items,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
      storageMode: 'supabase',
    };
  }

  const store = await readLocalStore();
  const normalizedQ = q.trim().toLowerCase();
  const normalizedTag = tag.trim().toLowerCase();

  const filtered = store.notes
    .filter((note) => {
      if (filter === 'trash') return note.isTrashed;
      if (note.isTrashed) return false;
      if (filter === 'pinned') return note.isPinned;
      if (filter === 'sketch') return note.hasSketch;
      return true;
    })
    .filter((note) => {
      if (!folderId || filter === 'trash') return true;
      if (folderId === 'unfiled') return note.folderId === null;
      return note.folderId === folderId;
    })
    .filter((note) => {
      if (!normalizedTag) return true;
      return note.tags.some((t) => t.toLowerCase() === normalizedTag);
    })
    .filter((note) => {
      if (!normalizedQ) return true;
      return (
        note.title.toLowerCase().includes(normalizedQ) ||
        note.plainText.toLowerCase().includes(normalizedQ) ||
        note.tags.some((t) => t.toLowerCase().includes(normalizedQ))
      );
    })
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const totalItems = filtered.length;
  const start = (page - 1) * pageSize;
  const pageItems = filtered.slice(start, start + pageSize).map(toListItem);

  return {
    data: pageItems,
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
    },
    storageMode: 'local',
  };
}

export async function getNoteById(id: string): Promise<NoteRecord | null> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw new Error(`Supabase fetch failed: ${error.message}`);
    return data ? mapSupabaseNote(data as SupabaseNoteRow) : null;
  }

  const store = await readLocalStore();
  return store.notes.find((n) => n.id === id) ?? null;
}

export async function createNote(input: {
  title: string;
  folderId?: string | null;
  content: NoteContentDoc;
  tags: string[];
  isPinned: boolean;
  tableStyle: TableStyle;
}): Promise<NoteRecord> {
  const signals = extractDocSignals(input.content);
  const mergedTags = Array.from(
    new Set([
      ...input.tags.map((t) => t.toLowerCase()),
      ...signals.inlineTags,
    ])
  ).slice(0, 20);

  const now = new Date().toISOString();
  const folderId = input.folderId ?? null;
  const supabase = await getSupabaseClient();

  if (supabase) {
    const { data, error } = await supabase
      .from('notes')
      .insert({
        folder_id: folderId,
        title: input.title,
        content: input.content,
        plain_text: signals.plainText,
        tags: mergedTags,
        is_pinned: input.isPinned,
        is_trashed: false,
        has_sketch: signals.hasSketch,
        has_image: signals.hasImage,
        table_style: input.tableStyle,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();

    if (error) throw new Error(`Supabase insert failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow);
  }

  const note: NoteRecord = {
    id: crypto.randomUUID(),
    folderId,
    title: input.title,
    content: input.content,
    plainText: signals.plainText,
    tags: mergedTags,
    isPinned: input.isPinned,
    isTrashed: false,
    hasSketch: signals.hasSketch,
    hasImage: signals.hasImage,
    tableStyle: input.tableStyle,
    createdAt: now,
    updatedAt: now,
  };

  const store = await readLocalStore();
  store.notes.unshift(note);
  await writeLocalStore(store);
  return note;
}

export async function updateNote(
  id: string,
  patch: {
    title?: string;
    folderId?: string | null;
    content?: NoteContentDoc;
    tags?: string[];
    isPinned?: boolean;
    isTrashed?: boolean;
    tableStyle?: TableStyle;
  }
): Promise<NoteRecord | null> {
  const existing = await getNoteById(id);
  if (!existing) return null;

  const nextContent = patch.content ?? existing.content;
  const signals = extractDocSignals(nextContent);
  const baseTags = patch.tags ?? existing.tags;
  const mergedTags = Array.from(
    new Set([...baseTags.map((t) => t.toLowerCase()), ...signals.inlineTags])
  ).slice(0, 20);

  const now = new Date().toISOString();
  const nextNote: NoteRecord = {
    ...existing,
    folderId: patch.folderId !== undefined ? patch.folderId : existing.folderId,
    title: patch.title !== undefined ? patch.title : existing.title,
    content: nextContent,
    plainText: signals.plainText,
    tags: mergedTags,
    isPinned: patch.isPinned !== undefined ? patch.isPinned : existing.isPinned,
    isTrashed: patch.isTrashed !== undefined ? patch.isTrashed : existing.isTrashed,
    hasSketch: signals.hasSketch,
    hasImage: signals.hasImage,
    tableStyle: patch.tableStyle ?? existing.tableStyle,
    updatedAt: now,
  };

  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('notes')
      .update({
        folder_id: nextNote.folderId,
        title: nextNote.title,
        content: nextNote.content,
        plain_text: nextNote.plainText,
        tags: nextNote.tags,
        is_pinned: nextNote.isPinned,
        is_trashed: nextNote.isTrashed,
        has_sketch: nextNote.hasSketch,
        has_image: nextNote.hasImage,
        table_style: nextNote.tableStyle,
        updated_at: now,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw new Error(`Supabase update failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow);
  }

  const store = await readLocalStore();
  const idx = store.notes.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  store.notes[idx] = nextNote;
  await writeLocalStore(store);
  return nextNote;
}

export async function deleteNotePermanently(id: string): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from('notes').delete().eq('id', id);
    if (error) throw new Error(`Supabase delete failed: ${error.message}`);
    return true;
  }

  const store = await readLocalStore();
  const next = store.notes.filter((n) => n.id !== id);
  if (next.length === store.notes.length) return false;
  store.notes = next;
  await writeLocalStore(store);
  return true;
}

/* ==================== IMAGE ASSETS ==================== */

export async function saveImageAsset(
  bytes: Uint8Array,
  format: VerifiedImageFormat
): Promise<{ url: string; storage: 'supabase' | 'local' | 'inline' }> {
  const fileName = `${crypto.randomUUID()}.${format.ext}`;
  const supabase = await getSupabaseClient();

  if (supabase) {
    const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'note-assets';
    const objectPath = `images/${fileName}`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(objectPath, bytes, {
        contentType: format.mime,
        upsert: false,
      });

    if (!error) {
      const { data } = supabase.storage.from(bucket).getPublicUrl(objectPath);
      return { url: data.publicUrl, storage: 'supabase' };
    }

    const base64 = Buffer.from(bytes).toString('base64');
    return {
      url: `data:${format.mime};base64,${base64}`,
      storage: 'inline',
    };
  }

  try {
    await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
    const target = path.join(LOCAL_UPLOAD_DIR, fileName);
    await fs.writeFile(target, bytes);
    return { url: `/api/uploads/${fileName}`, storage: 'local' };
  } catch {
    // Graceful fallback on read-only or locked filesystems
    const base64 = Buffer.from(bytes).toString('base64');
    return {
      url: `data:${format.mime};base64,${base64}`,
      storage: 'inline',
    };
  }
}

export async function readLocalUpload(
  fileName: string
): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!/^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/i.test(fileName)) {
    return null;
  }
  const resolved = path.resolve(LOCAL_UPLOAD_DIR, fileName);
  const root = path.resolve(LOCAL_UPLOAD_DIR);
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    return null;
  }

  try {
    const bytes = await fs.readFile(resolved);
    const ext = fileName.split('.').pop()?.toLowerCase();
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
    };
    return { bytes, mime: mimeMap[ext ?? 'png'] ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}
