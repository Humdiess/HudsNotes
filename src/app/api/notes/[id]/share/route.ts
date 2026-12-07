import { NextResponse } from 'next/server';
import { apiError, requireAuthUser } from '@/lib/api-helpers';
import { updateNoteShareSettings } from '@/lib/storage';
import { NoteIdSchema, UpdateShareSchema } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ id: string }>;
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

  const parsed = UpdateShareSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Pengaturan bagikan tidak valid.'
    );
  }

  try {
    const updated = await updateNoteShareSettings(user.id, id, parsed.data);
    if (!updated) {
      return apiError(404, 'NOT_FOUND', 'Catatan tidak ditemukan.');
    }
    return NextResponse.json({ data: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Update share failed:', msg);
    if (msg.includes('share_token') || msg.includes('share_permission')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Kolom bagikan (share_token) belum ada di Supabase. Jalankan supabase/schema.sql di SQL Editor.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal memperbarui pengaturan bagikan.');
  }
}
