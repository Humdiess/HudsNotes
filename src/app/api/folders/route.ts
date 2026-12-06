import { NextResponse } from 'next/server';
import { apiError, requireAuth } from '@/lib/api-helpers';
import { createFolder, listFolders } from '@/lib/storage';
import { CreateFolderSchema } from '@/lib/validation';

export async function GET() {
  const unauth = await requireAuth();
  if (unauth) return unauth;

  try {
    const folders = await listFolders();
    return NextResponse.json({ data: folders });
  } catch (err) {
    console.error('[HudsNotes] List folders failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat daftar folder.');
  }
}

export async function POST(request: Request) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = CreateFolderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Nama folder tidak valid.'
    );
  }

  try {
    const folder = await createFolder(parsed.data.name, parsed.data.parentId ?? null);
    return NextResponse.json({ data: folder }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Create folder failed:', msg);
    if (msg.includes('parent_id')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Kolom subfolder (parent_id) belum ada di Supabase. Jalankan SQL migrasi 2 baris di Supabase SQL Editor dulu.'
      );
    }
    if (msg.includes('row-level security')) {
      return apiError(
        403,
        'RLS_DENIED',
        'Akses ditolak RLS Supabase: jalankan supabase/schema.sql dengan HUDSNOTES_SESSION_SECRET yang sama atau isi SUPABASE_SECRET_KEY.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal membuat folder baru.');
  }
}
