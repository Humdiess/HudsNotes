import { NextResponse } from 'next/server';
import { apiError, requireAuthUser } from '@/lib/api-helpers';
import { createNote, listNotes } from '@/lib/storage';
import { CreateNoteSchema, ListNotesQuerySchema } from '@/lib/validation';

export async function GET(request: Request) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  const url = new URL(request.url);
  const parsed = ListNotesQuerySchema.safeParse({
    filter: url.searchParams.get('filter') ?? undefined,
    folderId: url.searchParams.get('folderId') ?? undefined,
    q: url.searchParams.get('q') ?? undefined,
    tag: url.searchParams.get('tag') ?? undefined,
    page: url.searchParams.get('page') ?? undefined,
    pageSize: url.searchParams.get('pageSize') ?? undefined,
  });

  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Parameter filter catatan tidak valid.',
      parsed.error.flatten()
    );
  }

  try {
    const result = await listNotes(user.id, parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] List notes failed:', msg);
    if (msg.includes('user_id')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Skema SaaS belum dijalankan di Supabase. Jalankan supabase/schema.sql di Supabase SQL Editor dulu.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat daftar catatan.');
  }
}

export async function POST(request: Request) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = CreateNoteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Data catatan baru tidak valid.',
      parsed.error.flatten()
    );
  }

  try {
    const created = await createNote(user.id, parsed.data);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Create note failed:', msg);
    if (msg.includes('user_id') || msg.includes('share_token')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Skema SaaS belum dijalankan di Supabase. Jalankan supabase/schema.sql di Supabase SQL Editor.'
      );
    }
    if (msg.includes('row-level security')) {
      return apiError(
        403,
        'RLS_DENIED',
        'Akses ditolak RLS Supabase: jalankan supabase/schema.sql di Supabase SQL Editor.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal membuat catatan baru.');
  }
}
