import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  checkLoginRateLimit,
  clearFailedLogin,
  recordFailedLogin,
  setLocalSessionCookie,
  isSupabaseAuthEnabled,
} from '@/lib/auth';
import { apiError, getClientIpKey } from '@/lib/api-helpers';
import {
  authenticateLocalUser,
  countLegacyUnclaimedRecords,
  getStorageMode,
} from '@/lib/storage';
import { LoginSchema } from '@/lib/validation';
import { createClient as createSupabaseServerClient } from '@/utils/supabase/server';

export async function POST(request: Request) {
  const clientKey = getClientIpKey(request);
  const limit = await checkLoginRateLimit(clientKey);
  if (!limit.allowed) {
    return apiError(
      429,
      'RATE_LIMITED',
      `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(limit.retryAfterSeconds / 60)} menit.`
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
      parsed.error.issues[0]?.message || 'Email dan password wajib diisi.'
    );
  }

  const { email, password } = parsed.data;

  if (isSupabaseAuthEnabled()) {
    const cookieStore = await cookies();
    const supabase = createSupabaseServerClient(cookieStore);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      await recordFailedLogin(clientKey);
      const lower = (error?.message || '').toLowerCase();
      if (lower.includes('email not confirmed')) {
        return apiError(
          403,
          'EMAIL_NOT_CONFIRMED',
          'Email belum dikonfirmasi. Buka kotak masuk email kamu untuk verifikasi dulu.'
        );
      }
      return apiError(401, 'INVALID_CREDENTIALS', 'Email atau password salah.');
    }

    await clearFailedLogin(clientKey);
    const metaName =
      typeof data.user.user_metadata?.display_name === 'string'
        ? data.user.user_metadata.display_name.trim()
        : '';
    const user = {
      id: data.user.id,
      email: data.user.email ?? email,
      displayName: metaName || email.split('@')[0] || 'Pengguna',
    };
    const legacy = await countLegacyUnclaimedRecords();

    return NextResponse.json({
      authenticated: true,
      user,
      storageMode: getStorageMode(),
      legacyCount: legacy,
    });
  }

  const user = await authenticateLocalUser(email, password);
  if (!user) {
    await recordFailedLogin(clientKey);
    return apiError(401, 'INVALID_CREDENTIALS', 'Email atau password salah.');
  }

  await clearFailedLogin(clientKey);
  await setLocalSessionCookie(user);
  const legacy = await countLegacyUnclaimedRecords();
  return NextResponse.json({
    authenticated: true,
    user,
    storageMode: getStorageMode(),
    legacyCount: legacy,
  });
}
