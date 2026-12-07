/**
 * Zero-Knowledge Client-Side End-to-End Encryption (AES-256-GCM + PBKDF2-SHA256)
 *
 * All customer PII (names, WhatsApp numbers, order notes) is encrypted in the browser
 * using a showroom-held 256-bit Data Encryption Key (DEK) before reaching the server/DB.
 *
 * Recovery guarantees zero vendor lock-in AND zero vendor visibility:
 * - The raw DEK is never sent to or stored on the server.
 * - An owner's Recovery Passphrase derives a Key Encryption Key (PBKDF2, 150,000 iters)
 *   in the browser to wrap the DEK; only that encrypted blob + salt is backed up in Supabase.
 */

export const ZK_PREFIX = 'zk1:';
const VAULT_STORAGE_PREFIX = 'showroom_zk_vault_v1_';

function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  // Fallback for Node test environments without globalThis.crypto populated
  const nodeCrypto = require('crypto');
  return nodeCrypto.webcrypto.subtle;
}

function getRandomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  const nodeCrypto = require('crypto');
  return new Uint8Array(nodeCrypto.randomBytes(length));
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function isZkEncrypted(val: string | undefined | null): boolean {
  return typeof val === 'string' && val.startsWith(ZK_PREFIX);
}

/**
 * Generates a fresh 256-bit AES-GCM Data Encryption Key encoded as base64url.
 */
export function generateVaultKey(): string {
  return toBase64Url(getRandomBytes(32));
}

async function importAesKey(keyB64: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const subtle = getSubtle();
  const raw = fromBase64Url(keyB64);
  return subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, usages);
}

export async function encryptZkString(
  plaintext: string | undefined | null,
  vaultKeyB64: string | null
): Promise<string> {
  if (!plaintext) return '';
  if (!vaultKeyB64 || isZkEncrypted(plaintext)) return plaintext;

  const subtle = getSubtle();
  const key = await importAesKey(vaultKeyB64, ['encrypt']);
  const iv = getRandomBytes(12);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, encoded);

  return `${ZK_PREFIX}${toBase64Url(iv)}:${toBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function decryptZkString(
  value: string | undefined | null,
  vaultKeyB64: string | null
): Promise<string> {
  if (!value) return '';
  if (!isZkEncrypted(value)) return value;
  if (!vaultKeyB64) return '[Encrypted — Unlock Vault]';

  try {
    const body = value.slice(ZK_PREFIX.length);
    const sep = body.indexOf(':');
    if (sep <= 0) return '[Encrypted]';
    const iv = fromBase64Url(body.slice(0, sep));
    const ct = fromBase64Url(body.slice(sep + 1));

    const subtle = getSubtle();
    const key = await importAesKey(vaultKeyB64, ['decrypt']);
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return '[Encrypted — Wrong or Missing Key]';
  }
}

async function derivePassphraseKey(
  passphrase: string,
  saltB64: string,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const passBytes = new TextEncoder().encode(passphrase.trim());
  const baseKey = await subtle.importKey('raw', passBytes, 'PBKDF2', false, ['deriveKey']);
  const salt = fromBase64Url(saltB64);

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 150000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

/**
 * Wraps (encrypts) the showroom's 256-bit DEK with a user-chosen Recovery Passphrase.
 * Safe to store the output in Supabase because only the passphrase unlocks it in the browser.
 */
export async function wrapVaultKeyWithPassphrase(
  vaultKeyB64: string,
  passphrase: string
): Promise<{ encryptedVaultKey: string; salt: string }> {
  const subtle = getSubtle();
  const salt = toBase64Url(getRandomBytes(16));
  const kek = await derivePassphraseKey(passphrase, salt, ['encrypt']);
  const iv = getRandomBytes(12);
  const rawDek = new TextEncoder().encode(vaultKeyB64);
  const wrapped = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, kek, rawDek);

  return {
    encryptedVaultKey: `wrap1:${toBase64Url(iv)}:${toBase64Url(new Uint8Array(wrapped))}`,
    salt,
  };
}

/**
 * Recovers the showroom's DEK on a new device using the Recovery Passphrase.
 */
export async function unwrapVaultKeyWithPassphrase(
  encryptedVaultKey: string,
  salt: string,
  passphrase: string
): Promise<string | null> {
  try {
    if (!encryptedVaultKey.startsWith('wrap1:')) return null;
    const body = encryptedVaultKey.slice('wrap1:'.length);
    const sep = body.indexOf(':');
    if (sep <= 0) return null;

    const iv = fromBase64Url(body.slice(0, sep));
    const ct = fromBase64Url(body.slice(sep + 1));
    const kek = await derivePassphraseKey(passphrase, salt, ['decrypt']);
    const subtle = getSubtle();
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      kek,
      ct as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

/**
 * Browser storage helpers (scoped per showroom slug; never transmitted to server)
 */
export function getLocalVaultKey(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(`${VAULT_STORAGE_PREFIX}${slug}`);
  } catch {
    return null;
  }
}

export function setLocalVaultKey(slug: string, keyB64: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${VAULT_STORAGE_PREFIX}${slug}`, keyB64);
  } catch {}
}

export function clearLocalVaultKey(slug: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`${VAULT_STORAGE_PREFIX}${slug}`);
  } catch {}
}

export function extractVaultKeyFromLocationHash(slug: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash || '';
    const match = hash.match(/vault=([A-Za-z0-9_-]{32,})/);
    if (match && match[1]) {
      setLocalVaultKey(slug, match[1]);
      // Clean URL hash immediately without triggering network reload
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
      return match[1];
    }
  } catch {}
  return null;
}
