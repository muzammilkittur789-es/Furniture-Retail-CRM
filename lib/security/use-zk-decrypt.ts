'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  isZkEncrypted,
  decryptZkString,
  getLocalVaultKey,
  setLocalVaultKey,
  clearLocalVaultKey,
  extractVaultKeyFromLocationHash,
} from '@/lib/security/zk-crypto';

export const ZK_VAULT_EVENT = 'zk-vault-updated';

export function emitVaultUpdatedEvent() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ZK_VAULT_EVENT));
  }
}

export function isValidVaultKeyFormat(candidate: string): boolean {
  try {
    const trimmed = candidate.trim();
    if (!trimmed) return false;
    const raw = atob(trimmed);
    return raw.length === 32;
  } catch {
    return false;
  }
}

/**
 * Masks encrypted ciphertext cleanly when the current device has not unlocked
 * the showroom Privacy Vault yet.
 */
export function formatLockedZkValue(value: string | undefined | null, fallbackLabel = 'Encrypted (Unlock Vault)'): string {
  if (!value) return '';
  return isZkEncrypted(value) ? fallbackLabel : value;
}

/**
 * Manages client-side Zero-Knowledge Vault state for a showroom slug.
 * Automatically picks up `#vault=<base64>` from URL hash fragments cleanly
 * (never transmitted to server logs) and reacts to cross-component unlocks.
 */
export function useShowroomVault(slug: string, encryptedVaultKey?: string | null) {
  const [vaultKey, setVaultKey] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const syncFromStorage = useCallback(() => {
    if (!slug) return;
    const fromHash = extractVaultKeyFromLocationHash(slug);
    if (fromHash && isValidVaultKeyFormat(fromHash)) {
      setVaultKey(fromHash);
      setHydrated(true);
      return;
    }
    const stored = getLocalVaultKey(slug);
    setVaultKey(stored && isValidVaultKeyFormat(stored) ? stored : null);
    setHydrated(true);
  }, [slug]);

  useEffect(() => {
    syncFromStorage();
    const handler = () => syncFromStorage();
    window.addEventListener(ZK_VAULT_EVENT, handler);
    return () => window.removeEventListener(ZK_VAULT_EVENT, handler);
  }, [syncFromStorage]);

  const lockThisDevice = useCallback(() => {
    clearLocalVaultKey(slug);
    setVaultKey(null);
    emitVaultUpdatedEvent();
  }, [slug]);

  const storeKeyOnDevice = useCallback(
    (keyB64: string) => {
      setLocalVaultKey(slug, keyB64.trim());
      setVaultKey(keyB64.trim());
      emitVaultUpdatedEvent();
    },
    [slug]
  );

  return {
    vaultKey,
    hydrated,
    isVaultConfigured: Boolean(encryptedVaultKey),
    isUnlocked: Boolean(vaultKey),
    needsUnlock: Boolean(encryptedVaultKey) && !vaultKey,
    storeKeyOnDevice,
    lockThisDevice,
    refreshVaultKey: syncFromStorage,
  };
}

/**
 * Decrypts quote arrays strictly in browser memory using the showroom Vault Key.
 */
export function useZkDecryptQuotes<T extends Record<string, any>>(
  quotes: T[],
  vaultKey: string | null
): T[] {
  const [decrypted, setDecrypted] = useState<T[]>(() =>
    quotes.map((q) => applyLockedMaskToQuote(q))
  );

  useEffect(() => {
    let cancelled = false;

    if (!quotes || quotes.length === 0) {
      setDecrypted([]);
      return;
    }

    if (!vaultKey) {
      setDecrypted(quotes.map((q) => applyLockedMaskToQuote(q)));
      return;
    }

    (async () => {
      const next = await Promise.all(
        quotes.map(async (q) => {
          const hasEncrypted =
            isZkEncrypted(q.customer_name) ||
            isZkEncrypted(q.customerName) ||
            isZkEncrypted(q.customer_whatsapp) ||
            isZkEncrypted(q.customerWhatsapp) ||
            isZkEncrypted(q.order_notes) ||
            isZkEncrypted(q.orderNotes);

          if (!hasEncrypted) return q;

          const decName = q.customer_name
            ? await decryptZkString(q.customer_name, vaultKey)
            : q.customerName
            ? await decryptZkString(q.customerName, vaultKey)
            : q.customer_name;
          const decPhone = q.customer_whatsapp
            ? await decryptZkString(q.customer_whatsapp, vaultKey)
            : q.customerWhatsapp
            ? await decryptZkString(q.customerWhatsapp, vaultKey)
            : q.customer_whatsapp;
          const decNotes = q.order_notes
            ? await decryptZkString(q.order_notes, vaultKey)
            : q.orderNotes
            ? await decryptZkString(q.orderNotes, vaultKey)
            : q.order_notes;

          return {
            ...q,
            ...(q.customer_name !== undefined ? { customer_name: decName } : {}),
            ...(q.customerName !== undefined ? { customerName: decName } : {}),
            ...(q.customer_whatsapp !== undefined ? { customer_whatsapp: decPhone } : {}),
            ...(q.customerWhatsapp !== undefined ? { customerWhatsapp: decPhone } : {}),
            ...(q.order_notes !== undefined ? { order_notes: decNotes } : {}),
            ...(q.orderNotes !== undefined ? { orderNotes: decNotes } : {}),
          };
        })
      );

      if (!cancelled) setDecrypted(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [quotes, vaultKey]);

  return decrypted;
}

function applyLockedMaskToQuote<T extends Record<string, any>>(q: T): T {
  const hasEncrypted =
    isZkEncrypted(q.customer_name) ||
    isZkEncrypted(q.customerName) ||
    isZkEncrypted(q.customer_whatsapp) ||
    isZkEncrypted(q.customerWhatsapp) ||
    isZkEncrypted(q.order_notes) ||
    isZkEncrypted(q.orderNotes);

  if (!hasEncrypted) return q;

  return {
    ...q,
    ...(isZkEncrypted(q.customer_name) ? { customer_name: 'Encrypted Client (Unlock Vault)' } : {}),
    ...(isZkEncrypted(q.customerName) ? { customerName: 'Encrypted Client (Unlock Vault)' } : {}),
    ...(isZkEncrypted(q.customer_whatsapp) ? { customer_whatsapp: 'Locked' } : {}),
    ...(isZkEncrypted(q.customerWhatsapp) ? { customerWhatsapp: 'Locked' } : {}),
    ...(isZkEncrypted(q.order_notes) ? { order_notes: 'Encrypted Note' } : {}),
    ...(isZkEncrypted(q.orderNotes) ? { orderNotes: 'Encrypted Note' } : {}),
  };
}

/**
 * Decrypts CRM follow-up lead arrays strictly inside browser memory.
 */
export function useZkDecryptFollowUps<T extends Record<string, any>>(
  leads: T[],
  vaultKey: string | null
): T[] {
  const [decrypted, setDecrypted] = useState<T[]>(() =>
    leads.map((l) => applyLockedMaskToLead(l))
  );

  useEffect(() => {
    let cancelled = false;

    if (!leads || leads.length === 0) {
      setDecrypted([]);
      return;
    }

    if (!vaultKey) {
      setDecrypted(leads.map((l) => applyLockedMaskToLead(l)));
      return;
    }

    (async () => {
      const next = await Promise.all(
        leads.map(async (l) => {
          const hasEncrypted =
            isZkEncrypted(l.customerName) ||
            isZkEncrypted(l.customerWhatsapp) ||
            isZkEncrypted(l.orderNotes) ||
            isZkEncrypted(l.managerNote);

          if (!hasEncrypted) return l;

          return {
            ...l,
            customerName: await decryptZkString(l.customerName, vaultKey),
            customerWhatsapp: await decryptZkString(l.customerWhatsapp, vaultKey),
            ...(l.orderNotes ? { orderNotes: await decryptZkString(l.orderNotes, vaultKey) } : {}),
            ...(l.managerNote ? { managerNote: await decryptZkString(l.managerNote, vaultKey) } : {}),
          };
        })
      );

      if (!cancelled) setDecrypted(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [leads, vaultKey]);

  return decrypted;
}

function applyLockedMaskToLead<T extends Record<string, any>>(l: T): T {
  const hasEncrypted =
    isZkEncrypted(l.customerName) ||
    isZkEncrypted(l.customerWhatsapp) ||
    isZkEncrypted(l.orderNotes) ||
    isZkEncrypted(l.managerNote);

  if (!hasEncrypted) return l;

  return {
    ...l,
    ...(isZkEncrypted(l.customerName) ? { customerName: 'Encrypted Client (Unlock Vault)' } : {}),
    ...(isZkEncrypted(l.customerWhatsapp) ? { customerWhatsapp: 'Locked' } : {}),
    ...(isZkEncrypted(l.orderNotes) ? { orderNotes: 'Encrypted Note' } : {}),
    ...(isZkEncrypted(l.managerNote) ? { managerNote: 'Encrypted Note' } : {}),
  };
}
