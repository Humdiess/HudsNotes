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
  countLegacyUnclaimedRecords,
  getStorageMode,
  registerLocalUser,
} from '@/lib/storage';
import { RegisterSchema } from '@/lib/validation';
import { createClient as createSupabaseServerClient } from '@/utils/supabase/server';

export async function POST(request: Request) {
  const clientKey = getClientIpKey(request);
  const limit = await checkLoginRateLimit(clientKey);
  if (!limit.allowed) {
    return apiError(
      429,
      'RATE_LIMITED',
      `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(limit.retryAfterSeconds / 60)} menit.`
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'INVALID_JSON', 'Format permintaan tidak valid.');
  }

  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Data pendaftaran tidak valid.'
    );
  }

  const { displayName, email, password } = parsed.data;

  if (isSupabaseAuthEnabled()) {
    const cookieStore = await cookies();
    const supabase = createSupabaseServerClient(cookieStore);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
      },
    });

    if (error) {
      await recordFailedLogin(clientKey);
      const lower = error.message.toLowerCase();
      if (lower.includes('already registered') || lower.includes('already exists')) {
        return apiError(409, 'EMAIL_EXISTS', 'Email ini sudah terdaftar. Silakan masuk.');
      }
      if (lower.includes('rate limit') || lower.includes('too many')) {
        return apiError(429, 'RATE_LIMITED', 'Batas pendaftaran email Supabase tercapai. Coba lagi sebentar.');
      }
      return apiError(400, 'REGISTER_FAILED', error.message || 'Gagal mendaftar akun.');
    }

    await clearFailedLogin(clientKey);
    const needsEmailConfirm = !data.session;
    const legacy = data.session ? await countLegacyUnclaimedRecords() : { notes: 0, folders: 0 };

    return NextResponse.json(
      {
        authenticated: Boolean(data.session),
        needsEmailConfirm,
        user: data.user
          ? {
              id: data.user.id,
              email: data.user.email ?? email,
              displayName,
            }
          : null,
        storageMode: getStorageMode(),
        legacyCount: legacy,
      },
      { status: 201 }
    );
  }

  const { user, conflict } = await registerLocalUser({
    displayName,
    email,
    password,
  });
  if (conflict || !user) {
    await recordFailedLogin(clientKey);
    return apiError(409, 'EMAIL_EXISTS', 'Email ini sudah terdaftar. Silakan masuk.');
  }

  await clearFailedLogin(clientKey);
  await setLocalSessionCookie(user);
  const legacy = await countLegacyUnclaimedRecords();
  return NextResponse.json(
    {
      authenticated: true,
      needsEmailConfirm: false,
      user,
      storageMode: getStorageMode(),
      legacyCount: legacy,
    },
    { status: 201 }
  );
}
