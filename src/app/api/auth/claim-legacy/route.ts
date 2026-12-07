import { NextResponse } from 'next/server';
import {
  checkLoginRateLimit,
  clearFailedLogin,
  recordFailedLogin,
  verifyLegacyVaultPassword,
} from '@/lib/auth';
import { apiError, getClientIpKey, requireAuthUser } from '@/lib/api-helpers';
import { claimLegacyWorkspace } from '@/lib/storage';
import { ClaimLegacySchema } from '@/lib/validation';

export async function POST(request: Request) {
  const { user, error: authErr } = await requireAuthUser();
  if (authErr) return authErr;

  const clientKey = `claim:${getClientIpKey(request)}`;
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

  const parsed = ClaimLegacySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      422,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Masukkan password catatan lama.'
    );
  }

  if (!verifyLegacyVaultPassword(parsed.data.vaultPassword)) {
    await recordFailedLogin(clientKey);
    return apiError(401, 'INVALID_VAULT_PASSWORD', 'Password catatan lama salah.');
  }

  await clearFailedLogin(clientKey);
  try {
    const result = await claimLegacyWorkspace(user.id);
    return NextResponse.json({ data: result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    console.error('[HudsNotes] Legacy claim failed:', msg);
    return apiError(500, 'CLAIM_FAILED', 'Gagal memindahkan catatan lama ke akunmu.');
  }
}
