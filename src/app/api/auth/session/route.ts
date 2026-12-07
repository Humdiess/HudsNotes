import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { countLegacyUnclaimedRecords, getStorageMode } from '@/lib/storage';

export async function GET() {
  const user = await getCurrentUser();
  const legacyCount = user
    ? await countLegacyUnclaimedRecords()
    : { notes: 0, folders: 0 };
  return NextResponse.json({
    authenticated: Boolean(user),
    user,
    storageMode: getStorageMode(),
    legacyCount,
  });
}
