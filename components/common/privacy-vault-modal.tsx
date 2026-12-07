'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Unlock,
  KeyRound,
  Download,
  Copy,
  Check,
  X,
  AlertTriangle,
  Smartphone,
  Eye,
  EyeOff,
} from 'lucide-react';
import { ShowroomConfig } from '@/lib/types/database';
import {
  generateVaultKey,
  wrapVaultKeyWithPassphrase,
  unwrapVaultKeyWithPassphrase,
} from '@/lib/security/zk-crypto';
import { saveShowroomVaultKeyAction } from '@/app/(admin)/admin/actions';
import { isValidVaultKeyFormat } from '@/lib/security/use-zk-decrypt';

interface PrivacyVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  showroom: ShowroomConfig;
  mode: 'admin' | 'sales';
  vaultKey: string | null;
  onStoreKey: (keyB64: string) => void;
  onLockDevice: () => void;
  onShowroomUpdated?: () => void;
}

export function PrivacyVaultModal({
  isOpen,
  onClose,
  showroom,
  mode,
  vaultKey,
  onStoreKey,
  onLockDevice,
  onShowroomUpdated,
}: PrivacyVaultModalProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [manualKeyInput, setManualKeyInput] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [unlockTab, setUnlockTab] = useState<'passphrase' | 'key'>(
    mode === 'admin' ? 'passphrase' : 'key'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedSalesLink, setCopiedSalesLink] = useState(false);
  const [showChangePassphrase, setShowChangePassphrase] = useState(false);

  if (!isOpen) return null;

  const isVaultConfigured = Boolean(showroom.encrypted_vault_key && showroom.vault_salt);
  const isUnlocked = Boolean(vaultKey);

  const downloadRecoveryTxt = (keyB64: string) => {
    const salesSetupUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/s/${showroom.slug}#vault=${encodeURIComponent(keyB64)}`
        : '';

    const content = [
      '====================================================================',
      `ZERO-KNOWLEDGE PRIVACY RECOVERY KIT — ${showroom.name.toUpperCase()}`,
      '====================================================================',
      '',
      'KEEP THIS FILE OFFLINE AND CONFIDENTIAL.',
      'Your customer names, WhatsApp numbers, and order notes are encrypted',
      'with 256-bit AES-GCM inside your own browser before reaching the cloud.',
      'Neither your software provider nor the database host can read this data.',
      '',
      `Showroom Name : ${showroom.name}`,
      `Showroom Slug : ${showroom.slug}`,
      `Generated On  : ${new Date().toLocaleString('en-IN')}`,
      '',
      'MASTER VAULT RECOVERY KEY (Paste on any new Admin or Sales tablet):',
      keyB64,
      '',
      'ONE-CLICK SALES TEAM SETUP LINK (Open once on showroom tablets/phones):',
      salesSetupUrl,
      '',
      '====================================================================',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${showroom.slug}-privacy-recovery-key.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleActivateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (passphrase.trim().length < 8) {
      setError('Recovery passphrase must be at least 8 characters long.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setError('Passphrases do not match.');
      return;
    }

    setLoading(true);
    try {
      const freshKey = generateVaultKey();
      const wrapped = await wrapVaultKeyWithPassphrase(freshKey, passphrase);
      const res = await saveShowroomVaultKeyAction(wrapped.encryptedVaultKey, wrapped.salt);

      if (!res.success) {
        setError(res.error || 'Could not save encrypted recovery envelope.');
        setLoading(false);
        return;
      }

      onStoreKey(freshKey);
      downloadRecoveryTxt(freshKey);
      setPassphrase('');
      setConfirmPassphrase('');
      setSuccessMsg(
        'Zero-Knowledge Privacy Vault activated! Your Recovery Key file has been downloaded — keep it safe.'
      );
      onShowroomUpdated?.();
    } catch (err: any) {
      setError(err?.message || 'Encryption setup failed on this browser.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlockWithPassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!showroom.encrypted_vault_key || !showroom.vault_salt) {
      setError('No recovery envelope found for this showroom.');
      return;
    }
    if (!passphrase.trim()) {
      setError('Enter your Owner Recovery Passphrase.');
      return;
    }

    setLoading(true);
    try {
      const unwrapped = await unwrapVaultKeyWithPassphrase(
        showroom.encrypted_vault_key,
        showroom.vault_salt,
        passphrase
      );

      if (!unwrapped || !isValidVaultKeyFormat(unwrapped)) {
        setError('Incorrect recovery passphrase. Please check and try again.');
        setLoading(false);
        return;
      }

      onStoreKey(unwrapped);
      setPassphrase('');
      setSuccessMsg('Vault unlocked on this device! Decrypted client records are now visible.');
    } catch {
      setError('Failed to verify recovery passphrase.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlockWithRawKey = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleaned = manualKeyInput.trim();
    if (!isValidVaultKeyFormat(cleaned)) {
      setError('Invalid Recovery Key format. Paste the full 44-character key from your Recovery Kit.');
      return;
    }

    onStoreKey(cleaned);
    setManualKeyInput('');
    setSuccessMsg('Vault key saved on this device!');
  };

  const handleUpdatePassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!vaultKey) return;
    if (passphrase.trim().length < 8) {
      setError('New recovery passphrase must be at least 8 characters.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setError('Passphrases do not match.');
      return;
    }

    setLoading(true);
    try {
      const wrapped = await wrapVaultKeyWithPassphrase(vaultKey, passphrase);
      const res = await saveShowroomVaultKeyAction(wrapped.encryptedVaultKey, wrapped.salt);
      if (!res.success) {
        setError(res.error || 'Failed to update recovery passphrase.');
        setLoading(false);
        return;
      }
      setPassphrase('');
      setConfirmPassphrase('');
      setShowChangePassphrase(false);
      setSuccessMsg('Recovery passphrase updated! Existing encrypted data remains intact.');
      onShowroomUpdated?.();
    } catch {
      setError('Could not re-wrap vault key.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopySalesDeviceLink = async () => {
    if (!vaultKey || typeof window === 'undefined') return;
    const url = `${window.location.origin}/s/${showroom.slug}#vault=${encodeURIComponent(vaultKey)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSalesLink(true);
      setTimeout(() => setCopiedSalesLink(false), 3000);
    } catch {
      setError('Clipboard access blocked. Download the Recovery Kit .txt instead.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 bg-gradient-to-r from-slate-900 to-indigo-950 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">Zero-Knowledge Privacy Vault</h3>
              <p className="text-xs text-slate-300">{showroom.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition-colors"
            aria-label="Close privacy vault"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* STATE A: NOT CONFIGURED YET */}
          {!isVaultConfigured && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-100 text-xs text-indigo-950 space-y-1.5 leading-relaxed">
                <p className="font-bold text-indigo-900">100% Client-Side End-to-End Encryption</p>
                <p>
                  When activated, every customer name, WhatsApp number, and order note is encrypted using{' '}
                  <strong>256-bit AES-GCM</strong> directly inside your showroom devices before saving to the cloud.
                  Neither the software provider nor database administrators can read your customer records.
                </p>
              </div>

              {mode === 'admin' ? (
                <form onSubmit={handleActivateVault} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Set Owner Recovery Passphrase (min. 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassphrase ? 'text' : 'password'}
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder="e.g. Alishan#LuxuryVault2026"
                        className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassphrase((v) => !v)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                      >
                        {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Confirm Recovery Passphrase
                    </label>
                    <input
                      type={showPassphrase ? 'text' : 'password'}
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder="Re-enter recovery passphrase"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>

                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <strong>Important:</strong> Your recovery key stays strictly under your control. A{' '}
                    <code>.txt</code> Recovery Kit will also download automatically when activated.
                  </p>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
                  >
                    <KeyRound className="w-4 h-4" />
                    {loading ? 'Generating 256-Bit Vault...' : 'Activate Zero-Knowledge Vault'}
                  </button>
                </form>
              ) : (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                  Ask your Showroom Owner to activate the Zero-Knowledge Privacy Vault from the Admin Dashboard.
                </div>
              )}
            </div>
          )}

          {/* STATE B: CONFIGURED IN DB, LOCKED ON THIS DEVICE */}
          {isVaultConfigured && !isUnlocked && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900">
                <Lock className="w-5 h-5 shrink-0 text-amber-600" />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold">Privacy Vault Locked on This Browser</p>
                  <p>
                    Unlock once on this device to view existing encrypted customer records and encrypt new quotes.
                  </p>
                </div>
              </div>

              <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setUnlockTab('passphrase')}
                  className={`flex-1 py-2 rounded-lg transition-colors ${
                    unlockTab === 'passphrase' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Recovery Passphrase
                </button>
                <button
                  type="button"
                  onClick={() => setUnlockTab('key')}
                  className={`flex-1 py-2 rounded-lg transition-colors ${
                    unlockTab === 'key' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Paste Recovery Key
                </button>
              </div>

              {unlockTab === 'passphrase' ? (
                <form onSubmit={handleUnlockWithPassphrase} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Owner Recovery Passphrase
                    </label>
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Enter passphrase to unwrap Vault Key locally"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Unlock className="w-4 h-4" />
                    {loading ? 'Unwrapping Key...' : 'Unlock Vault on This Device'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleUnlockWithRawKey} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Master Recovery Key (44-char key from Owner or Recovery Kit)
                    </label>
                    <input
                      type="password"
                      value={manualKeyInput}
                      onChange={(e) => setManualKeyInput(e.target.value)}
                      placeholder="Paste Recovery Key..."
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <KeyRound className="w-4 h-4" />
                    Import Recovery Key
                  </button>
                </form>
              )}
            </div>
          )}

          {/* STATE C: CONFIGURED AND UNLOCKED */}
          {isUnlocked && vaultKey && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950">
                <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                <div className="text-xs leading-relaxed">
                  <p className="font-extrabold text-emerald-900">Vault Active & Unlocked on This Device</p>
                  <p>
                    New customer PII is encrypted with 256-bit AES-GCM before leaving this browser.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopySalesDeviceLink}
                  className="px-4 py-3 rounded-2xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  {copiedSalesLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Smartphone className="w-4 h-4" />}
                  {copiedSalesLink ? 'Sales Link Copied!' : 'Copy Sales Tablet Link'}
                </button>

                <button
                  type="button"
                  onClick={() => downloadRecoveryTxt(vaultKey)}
                  className="px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Download Recovery Kit (.txt)
                </button>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                <strong>Pair Staff Tablets Safely:</strong> Share the copied Sales Tablet Link internally with your
                salespeople. The key lives in the URL <code>#vault=</code> hash, so browsers never send it to any server.
              </p>

              {mode === 'admin' && (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  {!showChangePassphrase ? (
                    <button
                      type="button"
                      onClick={() => setShowChangePassphrase(true)}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Rotate / Update Owner Recovery Passphrase
                    </button>
                  ) : (
                    <form onSubmit={handleUpdatePassphrase} className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-800">Update Recovery Passphrase</p>
                      <input
                        type="password"
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder="New passphrase (min. 8 chars)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        required
                      />
                      <input
                        type="password"
                        value={confirmPassphrase}
                        onChange={(e) => setConfirmPassphrase(e.target.value)}
                        placeholder="Confirm new passphrase"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        required
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          {loading ? 'Updating...' : 'Save Passphrase'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowChangePassphrase(false)}
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    onLockDevice();
                    onClose();
                  }}
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock Vault on This Browser
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
