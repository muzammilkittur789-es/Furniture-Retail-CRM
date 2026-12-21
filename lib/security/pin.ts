import crypto from 'crypto';
import { promisify } from 'util';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_PREFIX = 'scrypt:';

export function isHashedPin(stored: string | undefined | null): boolean {
  return typeof stored === 'string' && stored.startsWith(SCRYPT_PREFIX);
}

/**
 * Hashes a 4-digit showroom PIN using salted scrypt (irreversible at rest in DB).
 */
export function hashPin(pin: string): string {
  const clean = pin.trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return `${SCRYPT_PREFIX}${salt}:${derived}`;
}

/**
 * Verifies a candidate PIN against either a `scrypt:` hash or a legacy plaintext PIN row.
 */
export function verifyPinAgainstStored(
  inputPin: string,
  storedPin: string | undefined | null
): boolean {
  if (!inputPin || !storedPin) return false;
  const cleanInput = inputPin.trim();

  if (storedPin.startsWith(SCRYPT_PREFIX)) {
    const body = storedPin.slice(SCRYPT_PREFIX.length);
    const sep = body.indexOf(':');
    if (sep <= 0) return false;
    const salt = body.slice(0, sep);
    const storedHex = body.slice(sep + 1);
    if (!salt || !storedHex) return false;

    try {
      const derivedBuf = crypto.scryptSync(cleanInput, salt, 32);
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derivedBuf.length !== storedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, storedBuf);
    } catch {
      return false;
    }
  }

  // Constant-time comparison for legacy seed plaintext rows prior to auto-migration
  const inBuf = Buffer.from(cleanInput, 'utf-8');
  const stBuf = Buffer.from(storedPin.trim(), 'utf-8');
  if (inBuf.length !== stBuf.length) return false;
  return crypto.timingSafeEqual(inBuf, stBuf);
}

/**
 * Non-blocking parallel-safe version of `verifyPinAgainstStored` using Node's libuv threadpool.
 */
export async function verifyPinAgainstStoredAsync(
  inputPin: string,
  storedPin: string | undefined | null
): Promise<boolean> {
  if (!inputPin || !storedPin) return false;
  const cleanInput = inputPin.trim();

  if (storedPin.startsWith(SCRYPT_PREFIX)) {
    const body = storedPin.slice(SCRYPT_PREFIX.length);
    const sep = body.indexOf(':');
    if (sep <= 0) return false;
    const salt = body.slice(0, sep);
    const storedHex = body.slice(sep + 1);
    if (!salt || !storedHex) return false;

    try {
      const derivedBuf = (await scryptAsync(cleanInput, salt, 32)) as Buffer;
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derivedBuf.length !== storedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, storedBuf);
    } catch {
      return false;
    }
  }

  const inBuf = Buffer.from(cleanInput, 'utf-8');
  const stBuf = Buffer.from(storedPin.trim(), 'utf-8');
  if (inBuf.length !== stBuf.length) return false;
  return crypto.timingSafeEqual(inBuf, stBuf);
}
