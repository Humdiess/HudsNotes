import 'server-only';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import type { AuthUser } from '@/types/note';

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export async function requireAuthUser(): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: apiError(
        401,
        'UNAUTHORIZED',
        'Sesi belum aktif. Silakan masuk terlebih dahulu.'
      ),
    };
  }
  return { user, error: null };
}

export function getClientIpKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return `ip:${first.slice(0, 64)}`;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return `ip:${realIp.slice(0, 64)}`;
  return 'ip:local';
}
