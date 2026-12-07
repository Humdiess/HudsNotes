import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { clearLocalSessionCookie, isSupabaseAuthEnabled } from '@/lib/auth';
import { createClient as createSupabaseServerClient } from '@/utils/supabase/server';

export async function POST() {
  if (isSupabaseAuthEnabled()) {
    try {
      const cookieStore = await cookies();
      const supabase = createSupabaseServerClient(cookieStore);
      await supabase.auth.signOut();
    } catch {
      // Ignore signout error if already signed out
    }
  }
  await clearLocalSessionCookie();
  return NextResponse.json({ authenticated: false });
}
