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
  AuthUser,
  FolderRecord,
  NoteContentDoc,
  NoteListItem,
  NoteRecord,
  PaginatedNotesResponse,
  SharePermission,
  TableStyle,
} from '@/types/note';
import {
  extractDocSignals,
  makeExcerpt,
  type VerifiedImageFormat,
} from '@/lib/validation';
import {
  decryptNoteBundleForOwner,
  decryptTextForOwner,
  encryptNoteBundleForOwner,
  encryptTextForOwner,
  generateShareToken,
  hashPasswordScrypt,
  verifyPasswordScrypt,
} from '@/lib/crypto';

const DATA_DIR =
  process.env.HUDSNOTES_DATA_DIR || path.join(process.cwd(), '.data');
const LOCAL_DB_FILE = path.join(DATA_DIR, 'hudsnotes.json');
const LOCAL_UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

interface SupabaseFolderRow {
  id: string;
  user_id?: string | null;
  parent_id?: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

interface SupabaseNoteRow {
  id: string;
  user_id?: string | null;
  folder_id?: string | null;
  title: string;
  content: unknown;
  plain_text: string;
  tags: string[];
  is_pinned: boolean;
  is_trashed: boolean;
  has_sketch: boolean;
  has_image: boolean;
  table_style: TableStyle;
  share_token?: string | null;
  share_permission?: SharePermission;
  created_at: string;
  updated_at: string;
}

interface LocalUserRow {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

interface LocalStoreData {
  users: LocalUserRow[];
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
  if (process.env.VERCEL === '1') {
    throw new Error(
      'Supabase wajib dikonfigurasi di produksi: isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return null;
}

function mapSupabaseNote(row: SupabaseNoteRow, ownerIdForCrypto: string): NoteRecord {
  const scopeId = row.user_id || ownerIdForCrypto;
  const decryptedTitle = decryptTextForOwner(row.title ?? '', scopeId);
  const bundle = decryptNoteBundleForOwner(
    row.content,
    row.plain_text ?? '',
    Array.isArray(row.tags) ? row.tags : [],
    scopeId
  );

  const sharePermission: SharePermission =
    row.share_permission === 'edit'
      ? 'edit'
      : row.share_permission === 'view'
        ? 'view'
        : 'private';

  return {
    id: row.id,
    userId: row.user_id ?? null,
    folderId: row.folder_id ?? null,
    title: decryptedTitle,
    content: bundle.content,
    plainText: bundle.plainText,
    tags: bundle.tags,
    isPinned: Boolean(row.is_pinned),
    isTrashed: Boolean(row.is_trashed),
    hasSketch: Boolean(row.has_sketch),
    hasImage: Boolean(row.has_image),
    tableStyle: row.table_style === 'clean' ? 'clean' : 'comic',
    shareToken: row.share_token ?? null,
    sharePermission,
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
    shareToken: note.shareToken,
    sharePermission: note.sharePermission,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

async function readLocalStore(): Promise<LocalStoreData> {
  try {
    const raw = await fs.readFile(LOCAL_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.map((f) => ({
            ...f,
            userId: f.userId ?? null,
            parentId: f.parentId ?? null,
          }))
        : [],
      notes: Array.isArray(parsed.notes)
        ? parsed.notes.map((n) => ({
            ...n,
            userId: n.userId ?? null,
            folderId: n.folderId ?? null,
            shareToken: n.shareToken ?? null,
            sharePermission: n.sharePermission ?? 'private',
          }))
        : [],
    };
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { users: [], folders: [], notes: [] };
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

/* ==================== LOCAL SAAS USERS (dev/test fallback) ==================== */

export async function registerLocalUser(input: {
  displayName: string;
  email: string;
  password: string;
}): Promise<{ user: AuthUser | null; conflict?: boolean }> {
  const store = await readLocalStore();
  const normalizedEmail = input.email.trim().toLowerCase();
  if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return { user: null, conflict: true };
  }
  const row: LocalUserRow = {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    displayName: input.displayName.trim(),
    passwordHash: hashPasswordScrypt(input.password),
    createdAt: new Date().toISOString(),
  };
  store.users.push(row);
  await writeLocalStore(store);
  return {
    user: { id: row.id, email: row.email, displayName: row.displayName },
  };
}

export async function authenticateLocalUser(
  email: string,
  password: string
): Promise<AuthUser | null> {
  const store = await readLocalStore();
  const normalizedEmail = email.trim().toLowerCase();
  const found = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!found) return null;
  if (!verifyPasswordScrypt(password, found.passwordHash)) return null;
  return { id: found.id, email: found.email, displayName: found.displayName };
}

/* ==================== LEGACY WORKSPACE CLAIM ==================== */

export async function countLegacyUnclaimedRecords(): Promise<{
  notes: number;
  folders: number;
}> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    try {
      const [{ count: noteCount }, { count: folderCount }] = await Promise.all([
        supabase
          .from('notes')
          .select('id', { count: 'exact', head: true })
          .is('user_id', null),
        supabase
          .from('folders')
          .select('id', { count: 'exact', head: true })
          .is('user_id', null),
      ]);
      return { notes: noteCount ?? 0, folders: folderCount ?? 0 };
    } catch {
      return { notes: 0, folders: 0 };
    }
  }

  const store = await readLocalStore();
  return {
    notes: store.notes.filter((n) => !n.userId).length,
    folders: store.folders.filter((f) => !f.userId).length,
  };
}

/**
 * Claims legacy (user_id IS NULL) folders & notes into the verified user's account
 * and immediately encrypts all claimed rows with the user's AES-256-GCM key.
 */
export async function claimLegacyWorkspace(
  userId: string
): Promise<{ claimedNotes: number; claimedFolders: number }> {
  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();

  if (supabase) {
    const [{ data: legacyFolders }, { data: legacyNotes }] = await Promise.all([
      supabase.from('folders').select('*').is('user_id', null),
      supabase.from('notes').select('*').is('user_id', null),
    ]);

    let claimedFolders = 0;
    for (const row of (legacyFolders ?? []) as SupabaseFolderRow[]) {
      const plainName = decryptTextForOwner(row.name, userId);
      const encName = encryptTextForOwner(plainName || 'Folder', userId);
      const { error } = await supabase
        .from('folders')
        .update({ user_id: userId, name: encName, updated_at: now })
        .eq('id', row.id)
        .is('user_id', null);
      if (!error) claimedFolders += 1;
    }

    let claimedNotes = 0;
    for (const row of (legacyNotes ?? []) as SupabaseNoteRow[]) {
      const mapped = mapSupabaseNote(row, userId);
      const encTitle = encryptTextForOwner(mapped.title, userId);
      const encBundle = encryptNoteBundleForOwner(
        {
          content: mapped.content,
          plainText: mapped.plainText,
          tags: mapped.tags,
        },
        userId
      );
      const { error } = await supabase
        .from('notes')
        .update({
          user_id: userId,
          title: encTitle,
          content: encBundle,
          plain_text: '',
          tags: [],
          updated_at: now,
        })
        .eq('id', row.id)
        .is('user_id', null);
      if (!error) claimedNotes += 1;
    }

    return { claimedNotes, claimedFolders };
  }

  const store = await readLocalStore();
  let claimedFolders = 0;
  let claimedNotes = 0;
  store.folders = store.folders.map((f) => {
    if (!f.userId) {
      claimedFolders += 1;
      return { ...f, userId, updatedAt: now };
    }
    return f;
  });
  store.notes = store.notes.map((n) => {
    if (!n.userId) {
      claimedNotes += 1;
      return { ...n, userId, updatedAt: now };
    }
    return n;
  });
  if (claimedFolders > 0 || claimedNotes > 0) {
    await writeLocalStore(store);
  }
  return { claimedNotes, claimedFolders };
}

/* ==================== FOLDERS (USER-SCOPED + ENCRYPTED) ==================== */

export async function listFolders(userId: string): Promise<FolderRecord[]> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const [{ data: folderRows, error: folderErr }, { data: noteRows }] =
      await Promise.all([
        supabase.from('folders').select('*').eq('user_id', userId),
        supabase
          .from('notes')
          .select('folder_id')
          .eq('user_id', userId)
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

    return ((folderRows ?? []) as SupabaseFolderRow[])
      .map((f) => ({
        id: f.id,
        userId: f.user_id ?? userId,
        parentId: f.parent_id ?? null,
        name: decryptTextForOwner(f.name, userId) || 'Folder',
        createdAt: f.created_at,
        updatedAt: f.updated_at,
        noteCount: counts.get(f.id) ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }

  const store = await readLocalStore();
  const userNotes = store.notes.filter((n) => n.userId === userId);
  const counts = new Map<string, number>();
  for (const n of userNotes) {
    if (!n.isTrashed && n.folderId) {
      counts.set(n.folderId, (counts.get(n.folderId) ?? 0) + 1);
    }
  }

  return store.folders
    .filter((f) => f.userId === userId)
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
    .map((f) => ({
      ...f,
      parentId: f.parentId ?? null,
      noteCount: counts.get(f.id) ?? 0,
    }));
}

export async function createFolder(
  userId: string,
  name: string,
  parentId: string | null = null
): Promise<FolderRecord> {
  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();
  if (supabase) {
    const encName = encryptTextForOwner(name, userId);
    const insertRow: Record<string, unknown> = {
      user_id: userId,
      name: encName,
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
      userId,
      parentId: row.parent_id ?? null,
      name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      noteCount: 0,
    };
  }

  const store = await readLocalStore();
  const validParent =
    parentId &&
    store.folders.some((f) => f.id === parentId && f.userId === userId)
      ? parentId
      : null;
  const folder: FolderRecord = {
    id: crypto.randomUUID(),
    userId,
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
  userId: string,
  id: string,
  patch: { name?: string; parentId?: string | null }
): Promise<{ folder: FolderRecord | null; cycleError?: boolean }> {
  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();

  if (supabase) {
    if (patch.parentId !== undefined) {
      const { data: allRows, error: listErr } = await supabase
        .from('folders')
        .select('id, parent_id')
        .eq('user_id', userId);
      if (listErr) {
        throw new Error(`Supabase folder check failed: ${listErr.message}`);
      }
      const normalized = (
        (allRows ?? []) as Array<{ id: string; parent_id: string | null }>
      ).map((r) => ({ id: r.id, parentId: r.parent_id ?? null }));
      if (wouldCreateFolderCycle(normalized, id, patch.parentId)) {
        return { folder: null, cycleError: true };
      }
    }

    const updatePayload: Record<string, unknown> = { updated_at: now };
    if (patch.name !== undefined) {
      updatePayload.name = encryptTextForOwner(patch.name, userId);
    }
    if (patch.parentId !== undefined) {
      updatePayload.parent_id = patch.parentId;
    }

    const { data, error } = await supabase
      .from('folders')
      .update(updatePayload)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) throw new Error(`Supabase update folder failed: ${error.message}`);
    if (!data) return { folder: null };
    const row = data as SupabaseFolderRow;
    return {
      folder: {
        id: row.id,
        userId,
        parentId: row.parent_id ?? null,
        name: decryptTextForOwner(row.name, userId),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    };
  }

  const store = await readLocalStore();
  const userFolders = store.folders.filter((f) => f.userId === userId);
  const idx = store.folders.findIndex((f) => f.id === id && f.userId === userId);
  if (idx === -1) return { folder: null };

  if (patch.parentId !== undefined) {
    if (wouldCreateFolderCycle(userFolders, id, patch.parentId)) {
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

export async function deleteFolder(userId: string, id: string): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from('folders')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new Error(`Supabase delete folder failed: ${error.message}`);
    return true;
  }

  const store = await readLocalStore();
  const target = store.folders.find((f) => f.id === id && f.userId === userId);
  if (!target) return false;
  const fallbackParent = target.parentId ?? null;
  store.folders = store.folders
    .filter((f) => !(f.id === id && f.userId === userId))
    .map((f) =>
      f.userId === userId && f.parentId === id
        ? { ...f, parentId: fallbackParent }
        : f
    );
  store.notes = store.notes.map((n) =>
    n.userId === userId && n.folderId === id ? { ...n, folderId: null } : n
  );
  await writeLocalStore(store);
  return true;
}

/* ==================== NOTES (USER-SCOPED + AES-256-GCM ENCRYPTED) ==================== */

export interface ListNotesParams {
  filter: 'all' | 'pinned' | 'sketch' | 'trash';
  folderId?: string;
  q: string;
  tag: string;
  page: number;
  pageSize: number;
}

export async function listNotes(
  userId: string,
  params: ListNotesParams
): Promise<PaginatedNotesResponse> {
  const { filter, folderId = '', q, tag, page, pageSize } = params;
  const normalizedQ = q.trim().toLowerCase();
  const normalizedTag = tag.trim().toLowerCase();
  const supabase = await getSupabaseClient();

  if (supabase) {
    let query = supabase
      .from('notes')
      .select('*')
      .eq('user_id', userId)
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

    const { data, error } = await query
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(500);

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    // Decrypt strictly for this user, then apply encrypted-safe search & tag filters in memory
    let decrypted = ((data ?? []) as SupabaseNoteRow[]).map((row) =>
      mapSupabaseNote(row, userId)
    );

    if (normalizedTag) {
      decrypted = decrypted.filter((n) =>
        n.tags.some((t) => t.toLowerCase() === normalizedTag)
      );
    }

    if (normalizedQ) {
      decrypted = decrypted.filter(
        (n) =>
          n.title.toLowerCase().includes(normalizedQ) ||
          n.plainText.toLowerCase().includes(normalizedQ) ||
          n.tags.some((t) => t.toLowerCase().includes(normalizedQ))
      );
    }

    const totalItems = decrypted.length;
    const start = (page - 1) * pageSize;
    const pageItems = decrypted.slice(start, start + pageSize).map(toListItem);

    return {
      data: pageItems,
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
  const filtered = store.notes
    .filter((note) => note.userId === userId)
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

export async function getNoteById(
  userId: string,
  id: string
): Promise<NoteRecord | null> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw new Error(`Supabase fetch failed: ${error.message}`);
    return data ? mapSupabaseNote(data as SupabaseNoteRow, userId) : null;
  }

  const store = await readLocalStore();
  return store.notes.find((n) => n.id === id && n.userId === userId) ?? null;
}

export async function createNote(
  userId: string,
  input: {
    title: string;
    folderId?: string | null;
    content: NoteContentDoc;
    tags: string[];
    isPinned: boolean;
    tableStyle: TableStyle;
  }
): Promise<NoteRecord> {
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
    const encTitle = encryptTextForOwner(input.title, userId);
    const encBundle = encryptNoteBundleForOwner(
      {
        content: input.content,
        plainText: signals.plainText,
        tags: mergedTags,
      },
      userId
    );

    const { data, error } = await supabase
      .from('notes')
      .insert({
        user_id: userId,
        folder_id: folderId,
        title: encTitle,
        content: encBundle,
        plain_text: '',
        tags: [],
        is_pinned: input.isPinned,
        is_trashed: false,
        has_sketch: signals.hasSketch,
        has_image: signals.hasImage,
        table_style: input.tableStyle,
        share_token: null,
        share_permission: 'private',
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();

    if (error) throw new Error(`Supabase insert failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow, userId);
  }

  const note: NoteRecord = {
    id: crypto.randomUUID(),
    userId,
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
    shareToken: null,
    sharePermission: 'private',
    createdAt: now,
    updatedAt: now,
  };

  const store = await readLocalStore();
  store.notes.unshift(note);
  await writeLocalStore(store);
  return note;
}

export async function updateNote(
  userId: string,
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
  const existing = await getNoteById(userId, id);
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
    const encTitle = encryptTextForOwner(nextNote.title, userId);
    const encBundle = encryptNoteBundleForOwner(
      {
        content: nextNote.content,
        plainText: nextNote.plainText,
        tags: nextNote.tags,
      },
      userId
    );

    const { data, error } = await supabase
      .from('notes')
      .update({
        folder_id: nextNote.folderId,
        title: encTitle,
        content: encBundle,
        plain_text: '',
        tags: [],
        is_pinned: nextNote.isPinned,
        is_trashed: nextNote.isTrashed,
        has_sketch: nextNote.hasSketch,
        has_image: nextNote.hasImage,
        table_style: nextNote.tableStyle,
        updated_at: now,
      })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) throw new Error(`Supabase update failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow, userId);
  }

  const store = await readLocalStore();
  const idx = store.notes.findIndex((n) => n.id === id && n.userId === userId);
  if (idx === -1) return null;
  store.notes[idx] = nextNote;
  await writeLocalStore(store);
  return nextNote;
}

export async function deleteNotePermanently(
  userId: string,
  id: string
): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new Error(`Supabase delete failed: ${error.message}`);
    return true;
  }

  const store = await readLocalStore();
  const next = store.notes.filter((n) => !(n.id === id && n.userId === userId));
  if (next.length === store.notes.length) return false;
  store.notes = next;
  await writeLocalStore(store);
  return true;
}

/* ==================== SHARE LINKS & MULTIPLAYER ==================== */

export async function updateNoteShareSettings(
  userId: string,
  noteId: string,
  input: { permission: SharePermission; regenerateToken?: boolean }
): Promise<NoteRecord | null> {
  const existing = await getNoteById(userId, noteId);
  if (!existing) return null;

  let nextToken = existing.shareToken;
  if (input.permission === 'private') {
    nextToken = input.regenerateToken ? null : existing.shareToken;
  } else if (!nextToken || input.regenerateToken) {
    nextToken = generateShareToken();
  }

  const now = new Date().toISOString();
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('notes')
      .update({
        share_permission: input.permission,
        share_token: nextToken,
        updated_at: now,
      })
      .eq('id', noteId)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) throw new Error(`Supabase share update failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow, userId);
  }

  const store = await readLocalStore();
  const idx = store.notes.findIndex(
    (n) => n.id === noteId && n.userId === userId
  );
  if (idx === -1) return null;
  store.notes[idx] = {
    ...store.notes[idx],
    sharePermission: input.permission,
    shareToken: nextToken,
    updatedAt: now,
  };
  await writeLocalStore(store);
  return store.notes[idx];
}

export async function getNoteByShareToken(
  token: string
): Promise<NoteRecord | null> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    // 1) Prefer token-gated RPC (zero-config across any browser/incognito/account!)
    const rpcRes = await supabase.rpc('get_shared_note_by_token', {
      p_token: token,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const row = rpcRes.data[0] as SupabaseNoteRow | undefined;
      if (!row) return null;
      return mapSupabaseNote(row, row.user_id || 'shared');
    }

    // 2) Fallback to direct RLS policy if RPC hasn't been created yet
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('share_token', token)
      .eq('is_trashed', false)
      .in('share_permission', ['view', 'edit'])
      .maybeSingle();

    if (error) throw new Error(`Supabase shared fetch failed: ${error.message}`);
    if (!data) return null;
    const row = data as SupabaseNoteRow;
    return mapSupabaseNote(row, row.user_id || 'shared');
  }

  const store = await readLocalStore();
  return (
    store.notes.find(
      (n) =>
        n.shareToken === token &&
        !n.isTrashed &&
        (n.sharePermission === 'view' || n.sharePermission === 'edit')
    ) ?? null
  );
}

export async function updateSharedNoteByToken(
  token: string,
  patch: {
    title?: string;
    content?: NoteContentDoc;
    tableStyle?: TableStyle;
  }
): Promise<NoteRecord | null> {
  const existing = await getNoteByShareToken(token);
  if (!existing || existing.sharePermission !== 'edit') return null;

  const ownerId = existing.userId || 'shared';
  const nextContent = patch.content ?? existing.content;
  const signals = extractDocSignals(nextContent);
  const mergedTags = Array.from(
    new Set([...existing.tags, ...signals.inlineTags])
  ).slice(0, 20);
  const nextTitle = patch.title !== undefined ? patch.title : existing.title;
  const nextTableStyle = patch.tableStyle ?? existing.tableStyle;
  const now = new Date().toISOString();

  const supabase = await getSupabaseClient();
  if (supabase) {
    const encTitle = encryptTextForOwner(nextTitle, ownerId);
    const encBundle = encryptNoteBundleForOwner(
      {
        content: nextContent,
        plainText: signals.plainText,
        tags: mergedTags,
      },
      ownerId
    );

    // 1) Prefer token-gated RPC (works for guests & other accounts regardless of vault header)
    const rpcRes = await supabase.rpc('update_shared_note_by_token', {
      p_token: token,
      p_title: encTitle,
      p_content: encBundle,
      p_has_sketch: signals.hasSketch,
      p_has_image: signals.hasImage,
      p_table_style: nextTableStyle,
      p_updated_at: now,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const row = rpcRes.data[0] as SupabaseNoteRow | undefined;
      return row ? mapSupabaseNote(row, ownerId) : null;
    }

    // 2) Fallback to direct RLS update
    const { data, error } = await supabase
      .from('notes')
      .update({
        title: encTitle,
        content: encBundle,
        plain_text: '',
        tags: [],
        has_sketch: signals.hasSketch,
        has_image: signals.hasImage,
        table_style: nextTableStyle,
        updated_at: now,
      })
      .eq('id', existing.id)
      .eq('share_token', token)
      .eq('share_permission', 'edit')
      .select('*')
      .single();

    if (error) throw new Error(`Supabase shared update failed: ${error.message}`);
    return mapSupabaseNote(data as SupabaseNoteRow, ownerId);
  }

  const store = await readLocalStore();
  const idx = store.notes.findIndex(
    (n) => n.id === existing.id && n.shareToken === token && n.sharePermission === 'edit'
  );
  if (idx === -1) return null;
  store.notes[idx] = {
    ...store.notes[idx],
    title: nextTitle,
    content: nextContent,
    plainText: signals.plainText,
    tags: mergedTags,
    hasSketch: signals.hasSketch,
    hasImage: signals.hasImage,
    tableStyle: nextTableStyle,
    updatedAt: now,
  };
  await writeLocalStore(store);
  return store.notes[idx];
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
    return { bytes, mime: mimeMap[ext || 'png'] || 'application/octet-stream' };
  } catch {
    return null;
  }
}
