import 'server-only';
import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import {
  createClient as createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/utils/supabase/server';
import { verifyPasswordScrypt } from '@/lib/crypto';
import type { AuthUser } from '@/types/note';

export const SESSION_COOKIE_NAME = 'hudsnotes_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const ROLLING_REFRESH_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 7;

const RATE_LIMIT_MAX_ATTEMPTS = 12;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

interface RateLimitEntry {
  attempts: number;
  windowStart: number;
}

const localRateLimitMap = new Map<string, RateLimitEntry>();

export function isSupabaseAuthEnabled(): boolean {
  if (process.env.HUDSNOTES_FORCE_LOCAL === '1') return false;
  return isSupabaseConfigured();
}

async function getSupabaseServer() {
  if (!isSupabaseAuthEnabled()) return null;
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

  throw new Error('HUDSNOTES_SESSION_SECRET must be configured in production.');
}

export function verifyLegacyVaultPassword(candidate: string): boolean {
  const configured = process.env.HUDSNOTES_PASSWORD_HASH?.trim();
  if (!configured) return false;
  return verifyPasswordScrypt(candidate, configured);
}

function signPayload(payload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
}

interface LocalSessionPayload {
  uid: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export function createLocalSessionToken(user: AuthUser): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + SESSION_MAX_AGE_SECONDS;
  const bodyObj: LocalSessionPayload = {
    uid: user.id,
    email: user.email,
    name: user.displayName,
    iat: nowSec,
    exp: expSec,
  };
  const encoded = Buffer.from(JSON.stringify(bodyObj), 'utf8').toString('base64url');
  const payload = `v2.${encoded}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

export function verifyLocalSessionToken(
  token: string | undefined
): { valid: boolean; user: AuthUser | null; shouldRefresh: boolean } {
  if (!token) return { valid: false, user: null, shouldRefresh: false };
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v2') {
    return { valid: false, user: null, shouldRefresh: false };
  }

  const [version, encoded, sig] = parts;
  const payload = `${version}.${encoded}`;
  const expectedSig = signPayload(payload);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, user: null, shouldRefresh: false };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<LocalSessionPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !parsed.uid ||
      !parsed.email ||
      !parsed.exp ||
      !parsed.iat ||
      parsed.exp <= nowSec
    ) {
      return { valid: false, user: null, shouldRefresh: false };
    }
    const ageMs = (nowSec - parsed.iat) * 1000;
    return {
      valid: true,
      user: {
        id: parsed.uid,
        email: parsed.email,
        displayName: parsed.name || parsed.email.split('@')[0] || 'Pengguna',
      },
      shouldRefresh: ageMs > ROLLING_REFRESH_THRESHOLD_MS,
    };
  } catch {
    return { valid: false, user: null, shouldRefresh: false };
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

export async function setLocalSessionCookie(user: AuthUser): Promise<void> {
  const cookieStore = await cookies();
  const token = createLocalSessionToken(user);
  const secure = await shouldUseSecureCookie();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearLocalSessionCookie(): Promise<void> {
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

/**
 * Returns the server-verified authenticated user (Supabase Auth getUser() in SaaS mode,
 * signed HttpOnly session cookie in local mode). Never trusts unverified session payloads.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    if (isSupabaseAuthEnabled()) {
      const supabase = await getSupabaseServer();
      if (!supabase) return null;
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      const email = data.user.email ?? '';
      const meta = data.user.user_metadata ?? {};
      const metaName =
        (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
        (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
        (typeof meta.name === 'string' && meta.name.trim()) ||
        '';
      return {
        id: data.user.id,
        email,
        displayName: metaName || email.split('@')[0] || 'Pengguna',
      };
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const { valid, user, shouldRefresh } = verifyLocalSessionToken(token);
    if (!valid || !user) return null;
    if (shouldRefresh) {
      await setLocalSessionCookie(user).catch(() => {});
    }
    return user;
  } catch {
    return null;
  }
}

export async function isAuthenticated(): Promise<boolean> {
  return Boolean(await getCurrentUser());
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
      // Fallback to local map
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
      // Fallback to local map
    }
  }

  const entry = localRateLimitMap.get(clientKey);
  if (!entry || now - entry.windowStart >= RATE_LIMIT_WINDOW_MS) {
    localRateLimitMap.set(clientKey, { attempts: 1, windowStart: now });
  } else {
    entry.attempts += 1;
  }
}

export async function clearFailedLogin(clientKey: string): Promise<void> {
  const supabase = await getSupabaseServer();
  if (supabase) {
    try {
      await supabase.from('auth_rate_limits').delete().eq('client_key', clientKey);
    } catch {
      // Ignore
    }
  }
  localRateLimitMap.delete(clientKey);
}
