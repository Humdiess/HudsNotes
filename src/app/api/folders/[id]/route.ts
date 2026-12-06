import { NextResponse } from 'next/server';
import { apiError, requireAuth } from '@/lib/api-helpers';
import { deleteFolder, updateFolder } from '@/lib/storage';
import { NoteIdSchema, UpdateFolderSchema } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

  const { id } = await context.params;
  if (!NoteIdSchema.safeParse(id).success) {
    return apiError(400, 'INVALID_ID', 'ID folder tidak valid.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = UpdateFolderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Perubahan folder tidak valid.'
    );
  }

  try {
    const { folder, cycleError } = await updateFolder(id, parsed.data);
    if (cycleError) {
      return apiError(
        422,
        'FOLDER_CYCLE',
        'Folder tidak bisa dipindahkan ke dalam dirinya sendiri atau subfoldernya.'
      );
    }
    if (!folder) {
      return apiError(404, 'NOT_FOUND', 'Folder tidak ditemukan.');
    }
    return NextResponse.json({ data: folder });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Update folder failed:', msg);
    if (msg.includes('parent_id')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Kolom subfolder (parent_id) belum ada di Supabase. Jalankan SQL migrasi 2 baris di Supabase SQL Editor dulu.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal memperbarui folder.');
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

  const { id } = await context.params;
  if (!NoteIdSchema.safeParse(id).success) {
    return apiError(400, 'INVALID_ID', 'ID folder tidak valid.');
  }

  try {
    await deleteFolder(id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('[HudsNotes] Delete folder failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal menghapus folder.');
  }
}
