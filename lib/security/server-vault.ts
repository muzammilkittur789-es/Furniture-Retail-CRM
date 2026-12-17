import crypto from 'crypto';

export const ENC_PREFIX = 'enc2:';

let warnedWeakVaultSecret = false;

function getMasterSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (secret && secret.trim().length >= 16) {
    return secret.trim();
  }
  if (process.env.NODE_ENV === 'production' && !warnedWeakVaultSecret) {
    warnedWeakVaultSecret = true;
    console.error(
      '[SECURITY] AUTH_SESSION_SECRET is missing or <16 chars in production; fallback vault secret is active. Configure AUTH_SESSION_SECRET immediately.'
    );
  }
  return 'dev-alishan-local-session-secret-not-for-prod';
}

function deriveShowroomAesKey(showroomId: string): Buffer {
  return crypto
    .createHmac('sha256', getMasterSecret())
    .update(`showroom-db-vault-v2:${showroomId || 'alishan-showroom-001'}`)
    .digest();
}

export function isServerEncrypted(val: string | undefined | null): boolean {
  return typeof val === 'string' && val.startsWith(ENC_PREFIX);
}

/**
 * Encrypts sensitive customer fields transparently with per-showroom 256-bit AES-GCM
 * before persisting to Supabase or disk storage so database tables never store readable PII.
 */
export function encryptShowroomPii(
  plaintext: string | undefined | null,
  showroomId: string
): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(ENC_PREFIX) || plaintext.startsWith('zk1:')) {
    return plaintext;
  }

  const key = deriveShowroomAesKey(showroomId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Transparently decrypts stored customer fields inside authorized server readers.
 * Backward compatible with legacy plaintext rows and safely masks orphaned zk1: rows.
 */
export function decryptShowroomPii(
  value: string | undefined | null,
  showroomId: string,
  fallbackLabel = ''
): string {
  if (!value) return '';
  if (value.startsWith('zk1:')) {
    return fallbackLabel || 'Protected Client';
  }
  if (!value.startsWith(ENC_PREFIX)) {
    return value;
  }

  try {
    const parts = value.slice(ENC_PREFIX.length).split(':');
    if (parts.length !== 3) return fallbackLabel;

    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');

    const key = deriveShowroomAesKey(showroomId);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return fallbackLabel;
  }
}
