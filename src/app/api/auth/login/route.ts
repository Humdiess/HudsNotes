import { NextResponse } from 'next/server';
import {
  checkLoginRateLimit,
  clearFailedLogins,
  recordFailedLogin,
  setSessionCookie,
  verifyPassword,
} from '@/lib/auth';
import { apiError, getClientIpKey } from '@/lib/api-helpers';
import { LoginSchema } from '@/lib/validation';
import { getStorageMode } from '@/lib/storage';

export async function POST(request: Request) {
  const clientKey = getClientIpKey(request);
  const limit = await checkLoginRateLimit(clientKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: {
          code: 'RATE_LIMITED',
          message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(limit.retryAfterSeconds / 60)} menit.`,
        },
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      'Password wajib diisi.',
      parsed.error.flatten()
    );
  }

  try {
    const valid = verifyPassword(parsed.data.password);
    if (!valid) {
      await recordFailedLogin(clientKey);
      return apiError(401, 'INVALID_PASSWORD', 'Password salah. Periksa kembali lalu coba lagi.');
    }

    await clearFailedLogins(clientKey);
    await setSessionCookie();

    return NextResponse.json({
      authenticated: true,
      storageMode: getStorageMode(),
    });
  } catch (err) {
    console.error('[HudsNotes] Login failed:', err instanceof Error ? err.message : 'unknown');
    return apiError(
      500,
      'AUTH_CONFIG_ERROR',
      'Konfigurasi sesi server belum lengkap. Pastikan environment variable sudah diisi.'
    );
  }
}
