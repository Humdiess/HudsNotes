import { NextResponse } from 'next/server';
import { apiError, requireAuth } from '@/lib/api-helpers';
import { createNote, listNotes } from '@/lib/storage';
import { CreateNoteSchema, ListNotesQuerySchema } from '@/lib/validation';

export async function GET(request: Request) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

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
    const result = await listNotes(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    console.error('[HudsNotes] List notes failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat daftar catatan.');
  }
}

export async function POST(request: Request) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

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
    const created = await createNote(parsed.data);
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Create note failed:', msg);
    if (msg.includes('row-level security')) {
      return apiError(
        403,
        'RLS_DENIED',
        'Akses ditolak RLS Supabase: jalankan supabase/schema.sql dengan HUDSNOTES_SESSION_SECRET yang sama atau isi SUPABASE_SECRET_KEY.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal membuat catatan baru.');
  }
}
