import 'server-only';
import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import {
  createClient as createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/utils/supabase/server';

export const SESSION_COOKIE_NAME = 'hudsnotes_session';
// 365-day persistent session so the user only unlocks once per device
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const ROLLING_REFRESH_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 7;

// Salted scrypt hash only (never plaintext). Override via HUDSNOTES_PASSWORD_HASH env var.
const FALLBACK_PASSWORD_HASH =
  'scrypt:10d515c2f083cc1b6b6c6c0c7bdc24ea:9d4ee5902c53cf1279e8ceffd79e48a88f5e409abc55eed8a3fb7c897363e1c44a683a64e324f1db94715e233d730c0b2158eca87d1c5c085f9e86b16df79292';

const RATE_LIMIT_MAX_ATTEMPTS = 10;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

interface RateLimitEntry {
  attempts: number;
  windowStart: number;
}

const localRateLimitMap = new Map<string, RateLimitEntry>();

async function getSupabaseServer() {
  if (process.env.HUDSNOTES_FORCE_LOCAL === '1') return null;
  if (!isSupabaseConfigured()) return null;
  const cookieStore = await cookies();
  return createSupabaseServerClient(cookieStore);
}

function getSessionSecret(): Buffer {
  const explicit = process.env.HUDSNOTES_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 32) {
    return crypto.createHash('sha256').update(explicit).digest();
  }

  const secretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (secretKey && secretKey.length >= 24) {
    return crypto
      .createHash('sha256')
      .update(`hudsnotes-session:${secretKey}`)
      .digest();
  }

  if (process.env.NODE_ENV !== 'production') {
    return crypto
      .createHash('sha256')
      .update('hudsnotes-local-dev-only-key')
      .digest();
  }

  throw new Error(
    'HUDSNOTES_SESSION_SECRET must be configured in production.'
  );
}

export function verifyPassword(candidate: string): boolean {
  const configured =
    process.env.HUDSNOTES_PASSWORD_HASH?.trim() || FALLBACK_PASSWORD_HASH;
  const sep = configured.includes(':') ? ':' : '$';
  const parts = configured.split(sep);
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, saltHex, storedHex] = parts;
  if (!saltHex || !storedHex) return false;

  const expectedBuf = Buffer.from(storedHex, 'hex');
  const derivedBuf = crypto.scryptSync(candidate, saltHex, expectedBuf.length, {
    N: 16384,
    r: 8,
    p: 1,
  });

  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function signPayload(payload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
}

export function createSessionToken(): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + SESSION_MAX_AGE_SECONDS;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `v1.${nowSec}.${expSec}.${nonce}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { valid: boolean; shouldRefresh: boolean } {
  if (!token) return { valid: false, shouldRefresh: false };
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== 'v1') {
    return { valid: false, shouldRefresh: false };
  }

  const [version, iatStr, expStr, nonce, sig] = parts;
  const payload = `${version}.${iatStr}.${expStr}.${nonce}`;
  const expectedSig = signPayload(payload);

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, shouldRefresh: false };
  }

  const iat = Number(iatStr);
  const exp = Number(expStr);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(iat) || !Number.isFinite(exp) || exp <= nowSec) {
    return { valid: false, shouldRefresh: false };
  }

  const ageMs = (nowSec - iat) * 1000;
  return {
    valid: true,
    shouldRefresh: ageMs > ROLLING_REFRESH_THRESHOLD_MS,
  };
}

export async function isAuthenticated(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const { valid } = verifySessionToken(token);
    return valid;
  } catch {
    return false;
  }
}

async function shouldUseSecureCookie(): Promise<boolean> {
  if (process.env.VERCEL === '1') return true;
  try {
    const headerStore = await headers();
    const proto = headerStore.get('x-forwarded-proto');
    if (proto) {
      return proto.split(',')[0]?.trim().toLowerCase() === 'https';
    }
    const origin = headerStore.get('origin') || headerStore.get('referer') || '';
    if (origin.startsWith('https://')) return true;
  } catch {
    // Fallback outside request context
  }
  return false;
}

export async function setSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const token = createSessionToken();
  const secure = await shouldUseSecureCookie();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const secure = await shouldUseSecureCookie();
  cookieStore.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function checkLoginRateLimit(
  clientKey: string
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  const supabase = await getSupabaseServer();

  if (supabase) {
    try {
      const { data } = await supabase
        .from('auth_rate_limits')
        .select('attempts, window_start')
        .eq('client_key', clientKey)
        .maybeSingle();

      if (data) {
        const windowStart = new Date(data.window_start).getTime();
        const elapsed = now - windowStart;
        if (elapsed < RATE_LIMIT_WINDOW_MS && data.attempts >= RATE_LIMIT_MAX_ATTEMPTS) {
          return {
            allowed: false,
            retryAfterSeconds: Math.ceil((RATE_LIMIT_WINDOW_MS - elapsed) / 1000),
          };
        }
      }
      return { allowed: true, retryAfterSeconds: 0 };
    } catch {
      // Fallback to local map if optional table wasn't created yet
    }
  }

  const entry = localRateLimitMap.get(clientKey);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };
  const elapsed = now - entry.windowStart;
  if (elapsed >= RATE_LIMIT_WINDOW_MS) {
    localRateLimitMap.delete(clientKey);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (entry.attempts >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((RATE_LIMIT_WINDOW_MS - elapsed) / 1000),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordFailedLogin(clientKey: string): Promise<void> {
  const now = Date.now();
  const supabase = await getSupabaseServer();

  if (supabase) {
    try {
      const { data } = await supabase
        .from('auth_rate_limits')
        .select('attempts, window_start')
        .eq('client_key', clientKey)
        .maybeSingle();

      if (!data || now - new Date(data.window_start).getTime() >= RATE_LIMIT_WINDOW_MS) {
        await supabase.from('auth_rate_limits').upsert({
          client_key: clientKey,
          attempts: 1,
          window_start: new Date(now).toISOString(),
        });
      } else {
        await supabase
          .from('auth_rate_limits')
          .update({ attempts: data.attempts + 1 })
          .eq('client_key', clientKey);
      }
      return;
    } catch {
      // Fallback to local memory
    }
  }

  const existing = localRateLimitMap.get(clientKey);
  if (!existing || now - existing.windowStart >= RATE_LIMIT_WINDOW_MS) {
    localRateLimitMap.set(clientKey, { attempts: 1, windowStart: now });
  } else {
    localRateLimitMap.set(clientKey, {
      attempts: existing.attempts + 1,
      windowStart: existing.windowStart,
    });
  }
}

export async function clearFailedLogins(clientKey: string): Promise<void> {
  localRateLimitMap.delete(clientKey);
  const supabase = await getSupabaseServer();
  if (supabase) {
    try {
      await supabase.from('auth_rate_limits').delete().eq('client_key', clientKey);
    } catch {
      // ignore if table absent
    }
  }
}
