import { NextResponse } from 'next/server';
import { apiError, requireAuthUser } from '@/lib/api-helpers';
import {
  deleteNotePermanently,
  getNoteById,
  updateNote,
} from '@/lib/storage';
import { NoteIdSchema, UpdateNoteSchema } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  const { id } = await context.params;
  if (!NoteIdSchema.safeParse(id).success) {
    return apiError(400, 'INVALID_ID', 'ID catatan tidak valid.');
  }

  try {
    const note = await getNoteById(user.id, id);
    if (!note) {
      return apiError(404, 'NOT_FOUND', 'Catatan tidak ditemukan.');
    }
    return NextResponse.json({ data: note });
  } catch (err) {
    console.error('[HudsNotes] Get note failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat isi catatan.');
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  const { id } = await context.params;
  if (!NoteIdSchema.safeParse(id).success) {
    return apiError(400, 'INVALID_ID', 'ID catatan tidak valid.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = UpdateNoteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Perubahan catatan tidak valid.',
      parsed.error.flatten()
    );
  }

  try {
    const updated = await updateNote(user.id, id, parsed.data);
    if (!updated) {
      return apiError(404, 'NOT_FOUND', 'Catatan tidak ditemukan.');
    }
    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error('[HudsNotes] Update note failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal menyimpan perubahan catatan.');
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  const { id } = await context.params;
  if (!NoteIdSchema.safeParse(id).success) {
    return apiError(400, 'INVALID_ID', 'ID catatan tidak valid.');
  }

  const url = new URL(request.url);
  const permanent = url.searchParams.get('permanent') === 'true';

  try {
    if (permanent) {
      await deleteNotePermanently(user.id, id);
      return NextResponse.json({ deleted: true, permanent: true });
    }

    const trashed = await updateNote(user.id, id, { isTrashed: true, isPinned: false });
    if (!trashed) {
      return apiError(404, 'NOT_FOUND', 'Catatan tidak ditemukan.');
    }
    return NextResponse.json({ data: trashed, deleted: true, permanent: false });
  } catch (err) {
    console.error('[HudsNotes] Delete note failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal menghapus catatan.');
  }
}
