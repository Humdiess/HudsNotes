import { NextResponse } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { getStorageMode } from '@/lib/storage';

export async function GET() {
  const authenticated = await isAuthenticated();
  return NextResponse.json({
    authenticated,
    storageMode: getStorageMode(),
  });
}
