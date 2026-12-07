import { NextResponse } from 'next/server';
import { apiError, requireAuthUser } from '@/lib/api-helpers';
import { createFolder, listFolders } from '@/lib/storage';
import { CreateFolderSchema } from '@/lib/validation';

export async function GET() {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  try {
    const folders = await listFolders(user.id);
    return NextResponse.json({ data: folders });
  } catch (err) {
    console.error('[HudsNotes] List folders failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat daftar folder.');
  }
}

export async function POST(request: Request) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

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
    const folder = await createFolder(user.id, parsed.data.name, parsed.data.parentId ?? null);
    return NextResponse.json({ data: folder }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Create folder failed:', msg);
    if (msg.includes('parent_id') || msg.includes('user_id')) {
      return apiError(
        400,
        'MIGRATION_REQUIRED',
        'Skema subfolder / SaaS belum dijalankan di Supabase. Jalankan supabase/schema.sql di Supabase SQL Editor.'
      );
    }
    if (msg.includes('row-level security')) {
      return apiError(
        403,
        'RLS_DENIED',
        'Akses ditolak RLS Supabase: jalankan supabase/schema.sql di Supabase SQL Editor.'
      );
    }
    return apiError(500, 'STORAGE_ERROR', 'Gagal membuat folder baru.');
  }
}
