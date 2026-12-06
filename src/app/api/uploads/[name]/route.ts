import { NextResponse } from 'next/server';
import { apiError, requireAuth } from '@/lib/api-helpers';
import { readLocalUpload } from '@/lib/storage';

interface RouteContext {
  params: Promise<{ name: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const unauth = await requireAuth();
  if (unauth) return unauth;

  const { name } = await context.params;
  const asset = await readLocalUpload(name);
  if (!asset) {
    return apiError(404, 'NOT_FOUND', 'Gambar tidak ditemukan.');
  }

  return new NextResponse(new Uint8Array(asset.bytes), {
    status: 200,
    headers: {
      'Content-Type': asset.mime,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
