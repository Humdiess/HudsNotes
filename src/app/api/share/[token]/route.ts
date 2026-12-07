import { NextResponse } from 'next/server';
import { apiError } from '@/lib/api-helpers';
import { getNoteByShareToken, updateSharedNoteByToken } from '@/lib/storage';
import { ShareTokenSchema, UpdateSharedNoteSchema } from '@/lib/validation';

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!ShareTokenSchema.safeParse(token).success) {
    return apiError(400, 'INVALID_TOKEN', 'Link catatan tidak valid.');
  }

  try {
    const note = await getNoteByShareToken(token);
    if (!note) {
      return apiError(404, 'NOT_FOUND', 'Catatan tidak ditemukan atau sudah dibuat privat.');
    }
    // Strip owner userId from public payload
    return NextResponse.json({
      data: {
        ...note,
        userId: undefined,
      },
    });
  } catch (err) {
    console.error('[HudsNotes] Shared GET failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal memuat catatan yang dibagikan.');
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const { token } = await context.params;
  if (!ShareTokenSchema.safeParse(token).success) {
    return apiError(400, 'INVALID_TOKEN', 'Link catatan tidak valid.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = UpdateSharedNoteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Perubahan catatan tidak valid.',
      parsed.error.flatten()
    );
  }

  try {
    const updated = await updateSharedNoteByToken(token, parsed.data);
    if (!updated) {
      return apiError(403, 'FORBIDDEN', 'Catatan ini tidak mengizinkan edit bersama.');
    }
    return NextResponse.json({
      data: {
        ...updated,
        userId: undefined,
      },
    });
  } catch (err) {
    console.error('[HudsNotes] Shared PATCH failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'STORAGE_ERROR', 'Gagal menyimpan perubahan bersama.');
  }
}
