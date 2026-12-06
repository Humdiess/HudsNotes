import { NextResponse } from 'next/server';
import { apiError, requireAuth } from '@/lib/api-helpers';
import { saveImageAsset } from '@/lib/storage';
import {
  detectImageFormatByMagicBytes,
  MAX_UPLOAD_BYTES,
} from '@/lib/validation';

export async function POST(request: Request) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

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
    return apiError(
      422,
      'FILE_TOO_LARGE',
      'Ukuran gambar maksimal 5 MB.'
    );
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
