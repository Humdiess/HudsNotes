import { NextResponse } from 'next/server';
import { apiError } from '@/lib/api-helpers';
import { getCurrentUser } from '@/lib/auth';
import { getNoteByShareToken, saveImageAsset } from '@/lib/storage';
import {
  detectImageFormatByMagicBytes,
  MAX_UPLOAD_BYTES,
  ShareTokenSchema,
} from '@/lib/validation';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    const shareToken = request.headers.get('x-share-token')?.trim() || '';
    if (!ShareTokenSchema.safeParse(shareToken).success) {
      return apiError(401, 'UNAUTHORIZED', 'Sesi belum aktif. Silakan masuk terlebih dahulu.');
    }
    const shared = await getNoteByShareToken(shareToken);
    if (!shared || shared.sharePermission !== 'edit') {
      return apiError(403, 'FORBIDDEN', 'Tidak memiliki izin unggah gambar ke catatan ini.');
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, 'INVALID_FORM', 'Format unggahan gambar tidak valid.');
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return apiError(422, 'MISSING_FILE', 'Pilih file gambar terlebih dahulu.');
  }

  if (file.size === 0) {
    return apiError(422, 'EMPTY_FILE', 'File gambar kosong.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return apiError(422, 'FILE_TOO_LARGE', 'Ukuran gambar maksimal 5 MB.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const format = detectImageFormatByMagicBytes(bytes);

  if (!format) {
    return apiError(
      422,
      'UNSUPPORTED_IMAGE',
      'Format gambar harus PNG, JPG, WEBP, atau GIF yang valid.'
    );
  }

  try {
    const saved = await saveImageAsset(bytes, format);
    return NextResponse.json(
      {
        data: {
          url: saved.url,
          mime: format.mime,
          storage: saved.storage,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[HudsNotes] Upload failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(500, 'UPLOAD_FAILED', 'Gagal menyimpan gambar.');
  }
}
