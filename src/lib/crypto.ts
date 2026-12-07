import 'server-only';
import crypto from 'node:crypto';
import type { NoteContentDoc } from '@/types/note';
import { DEFAULT_EMPTY_DOC } from '@/lib/validation';

const ENC_PREFIX = 'enc:v1:';

export interface EncryptedNoteEnvelope {
  type: 'enc-v1';
  iv: string;
  tag: string;
  ct: string;
}

interface DecryptedNoteBundle {
  content: NoteContentDoc;
  plainText: string;
  tags: string[];
}

function getMasterKeyMaterial(): Buffer {
  const explicit =
    process.env.HUDSNOTES_ENCRYPTION_KEY?.trim() ||
    process.env.HUDSNOTES_SESSION_SECRET?.trim();

  if (explicit && explicit.length >= 24) {
    return crypto.createHash('sha256').update(explicit).digest();
  }

  const secretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (secretKey && secretKey.length >= 24) {
    return crypto
      .createHash('sha256')
      .update(`hudsnotes-enc:${secretKey}`)
      .digest();
  }

  if (process.env.NODE_ENV !== 'production') {
    return crypto
      .createHash('sha256')
      .update('hudsnotes-local-dev-encryption-key')
      .digest();
  }

  throw new Error(
    'HUDSNOTES_ENCRYPTION_KEY atau HUDSNOTES_SESSION_SECRET wajib diisi di produksi.'
  );
}

/**
 * Derives an isolated 256-bit AES-GCM key per user via HKDF-SHA256.
 * Content written to Supabase Postgres is opaque ciphertext unreadable in Table Editor.
 */
function deriveUserAesKey(ownerScopeId: string): Buffer {
  const ikm = getMasterKeyMaterial();
  const salt = Buffer.from(`hudsnotes:owner:${ownerScopeId}`, 'utf8');
  const info = Buffer.from('hudsnotes-aes-256-gcm-v1', 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, 32));
}

export function encryptTextForOwner(plaintext: string, ownerId: string): string {
  if (!plaintext) return '';
  const key = deriveUserAesKey(ownerId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptTextForOwner(stored: string, ownerId: string): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) {
    // Graceful backward compatibility for legacy unencrypted rows
    return stored;
  }
  const body = stored.slice(ENC_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, ctB64] = parts;
    const key = deriveUserAesKey(ownerId);
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(ctB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function encryptNoteBundleForOwner(
  bundle: DecryptedNoteBundle,
  ownerId: string
): EncryptedNoteEnvelope {
  const key = deriveUserAesKey(ownerId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const serialized = JSON.stringify(bundle);
  const encrypted = Buffer.concat([
    cipher.update(serialized, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    type: 'enc-v1',
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ct: encrypted.toString('base64url'),
  };
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedNoteEnvelope {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.type === 'enc-v1' &&
    typeof obj.iv === 'string' &&
    typeof obj.tag === 'string' &&
    typeof obj.ct === 'string'
  );
}

export function decryptNoteBundleForOwner(
  rawContent: unknown,
  fallbackPlainText: string,
  fallbackTags: string[],
  ownerId: string
): DecryptedNoteBundle {
  if (!isEncryptedEnvelope(rawContent)) {
    // Legacy unencrypted note row
    return {
      content: (rawContent as NoteContentDoc) ?? DEFAULT_EMPTY_DOC,
      plainText: fallbackPlainText ?? '',
      tags: Array.isArray(fallbackTags) ? fallbackTags : [],
    };
  }

  try {
    const key = deriveUserAesKey(ownerId);
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(rawContent.iv, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(rawContent.tag, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(rawContent.ct, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<DecryptedNoteBundle>;
    return {
      content: parsed.content ?? DEFAULT_EMPTY_DOC,
      plainText: typeof parsed.plainText === 'string' ? parsed.plainText : '',
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    };
  } catch {
    return {
      content: DEFAULT_EMPTY_DOC,
      plainText: '',
      tags: [],
    };
  }
}

export function generateShareToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })
    .toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPasswordScrypt(candidate: string, stored: string): boolean {
  const sep = stored.includes(':') ? ':' : '$';
  const parts = stored.split(sep);
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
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
