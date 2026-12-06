import 'server-only';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifySessionToken,
} from '@/lib/auth';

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

export async function requireAuth(): Promise<NextResponse | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const { valid, shouldRefresh } = verifySessionToken(token);

  if (!valid) {
    return apiError(401, 'UNAUTHORIZED', 'Sesi belum aktif. Silakan masuk terlebih dahulu.');
  }

  if (shouldRefresh) {
    await setSessionCookie();
  }

  return null;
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
