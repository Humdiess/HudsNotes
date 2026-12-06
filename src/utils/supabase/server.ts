import { createServerClient } from '@supabase/ssr';
import type { cookies } from 'next/headers';

export function getSupabaseConfig() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    '';

  // Prefer server secret key if provided; otherwise use standard publishable key
  const secretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    '';

  const key = secretKey || publishableKey;
  return { url, key, isSecretKey: Boolean(secretKey) };
}

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

export const createClient = (
  cookieStore: Awaited<ReturnType<typeof cookies>>
) => {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    throw new Error(
      'Supabase belum dikonfigurasi: isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }

  const vaultKey = process.env.HUDSNOTES_SESSION_SECRET?.trim() || '';

  return createServerClient(url, key, {
    global: vaultKey
      ? {
          headers: {
            'x-hudsnotes-key': vaultKey,
          },
        }
      : undefined,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component; safe to ignore when proxy refreshes sessions.
        }
      },
    },
  });
};
