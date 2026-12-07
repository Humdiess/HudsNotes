import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient as createSupabaseServerClient, isSupabaseConfigured } from '@/utils/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const nextRaw = url.searchParams.get('next') ?? '/';

  // Strict open-redirect guard: allow relative internal paths only
  const safeNext =
    nextRaw.startsWith('/') && !nextRaw.startsWith('//') && !nextRaw.includes('\\')
      ? nextRaw
      : '/';

  if (!code || !isSupabaseConfigured()) {
    return NextResponse.redirect(new URL('/?authError=oauth', url.origin));
  }

  try {
    const cookieStore = await cookies();
    const supabase = createSupabaseServerClient(cookieStore);
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('[HudsNotes] OAuth callback failed:', error.message);
      return NextResponse.redirect(new URL('/?authError=oauth', url.origin));
    }

    return NextResponse.redirect(new URL(safeNext, url.origin));
  } catch (err) {
    console.error(
      '[HudsNotes] OAuth exchange error:',
      err instanceof Error ? err.message : 'unknown'
    );
    return NextResponse.redirect(new URL('/?authError=oauth', url.origin));
  }
}
