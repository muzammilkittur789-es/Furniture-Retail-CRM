'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { StaffSession, ShowroomConfig } from '@/lib/types/database';
import { AdminPinModal } from './admin-pin-modal';
import { LiveClock } from '@/components/common/live-clock';
import { SubscriptionExpiryBanner } from '@/components/common/subscription-expiry-banner';
import { logoutAdminAction, saveShowroomVaultKeyAction } from '@/app/(admin)/admin/actions';
import { PrivacyVaultModal } from '@/components/common/privacy-vault-modal';
import { useShowroomVault } from '@/lib/security/use-zk-decrypt';
import {
  generateVaultKey,
  getLocalVaultKey,
  wrapVaultKeyWithPassphrase,
} from '@/lib/security/zk-crypto';
import { Lock } from 'lucide-react';
import {
  LayoutDashboard,
  BarChart3,
  Armchair,
  Tablet,
  LogOut,
  Menu,
  X,
  ChevronRight,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';

interface AdminShellProps {
  children: React.ReactNode;
  showroom?: ShowroomConfig;
  initialSession?: StaffSession | null;
  daysRemaining?: number;
}

const NAV_ITEMS = [
  {
    name: 'Dashboard',
    href: '/admin',
    icon: LayoutDashboard,
  },
  {
    name: 'Furniture Stock',
    href: '/admin/products',
    icon: Armchair,
  },
  {
    name: 'Sales Staff & PINs',
    href: '/admin/staff',
    icon: KeyRound,
  },
];

export function AdminShell({
  children,
  showroom,
  initialSession = null,
  daysRemaining,
}: AdminShellProps) {
  const showroomName = showroom?.name || 'Alishan Furnitures';
  const showroomCode = showroom?.short_code || 'AF';
  const pathname = usePathname();
  const router = useRouter();
  const [adminSession, setAdminSession] = useState<StaffSession | null>(initialSession);
  const [unlockedThisMount, setUnlockedThisMount] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [autoActivatedBanner, setAutoActivatedBanner] = useState(false);
  const autoInitRef = useRef(false);
  const {
    vaultKey,
    hydrated,
    isUnlocked,
    needsUnlock,
    storeKeyOnDevice,
    lockThisDevice,
  } = useShowroomVault(showroom?.slug || 'alishan', showroom?.encrypted_vault_key);

  useEffect(() => {
    setAdminSession(initialSession);
  }, [initialSession]);

  // Auto-enable End-to-End Zero-Knowledge Encryption by default with zero setup friction
  useEffect(() => {
    if (!hydrated || !unlockedThisMount || !adminSession || !showroom) return;
    if (showroom.encrypted_vault_key || vaultKey || getLocalVaultKey(showroom.slug)) return;
    if (autoInitRef.current) return;
    autoInitRef.current = true;

    (async () => {
      try {
        const freshKey = generateVaultKey();
        const autoRecoverySecret = generateVaultKey();
        const wrapped = await wrapVaultKeyWithPassphrase(freshKey, autoRecoverySecret);
        const res = await saveShowroomVaultKeyAction(
          wrapped.encryptedVaultKey,
          wrapped.salt,
          true
        );

        if (res.success && !res.alreadySet) {
          storeKeyOnDevice(freshKey);
          setAutoActivatedBanner(true);
          router.refresh();
        } else if (res.alreadySet) {
          router.refresh();
        }
      } catch (err) {
        console.warn('Auto E2EE vault initialization deferred:', err);
      }
    })();
  }, [hydrated, unlockedThisMount, adminSession, showroom, vaultKey, storeKeyOnDevice, router]);

  const handleAdminSuccess = (admin: StaffSession) => {
    setAdminSession(admin);
    setUnlockedThisMount(true);
    router.refresh();
  };

  const handleLogout = async () => {
    setUnlockedThisMount(false);
    setAdminSession(null);
    await logoutAdminAction();
    try {
      localStorage.removeItem('atelier_admin_session');
      sessionStorage.removeItem('atelier_admin_session');
    } catch (e) {
      console.warn(e);
    }
    router.refresh();
  };

  const isLocked = !unlockedThisMount || !adminSession;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-900 font-sans">
      {/* 1. Admin PIN Gate */}
      <AdminPinModal isOpen={isLocked} onSuccess={handleAdminSuccess} />

      {/* 2. Mobile Top Bar */}
      <div className="md:hidden bg-slate-900 text-white border-b border-slate-800 px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-display text-xs font-bold shadow-xs">
            {showroomCode}
          </div>
          <div>
            <span className="font-display font-bold text-white text-sm block leading-none">
              {showroomName}
            </span>
            <span className="text-[10px] text-indigo-400 font-semibold block">
              Owner Dashboard
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="p-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 transition active:scale-95"
          title="Open Menu"
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer Backdrop */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="md:hidden fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
        />
      )}

      {/* 3. Modern Slate-900 Sidebar (Desktop Sticky Left, Mobile Slide from Right) */}
      <aside
        className={`fixed top-0 right-0 z-50 h-screen w-72 bg-slate-900 text-slate-200 border-l md:border-l-0 md:border-r border-slate-800/80 flex flex-col justify-between transition-transform duration-300 shadow-2xl md:shadow-none md:static md:sticky md:top-0 md:left-0 ${
          isMobileMenuOpen ? 'translate-x-0' : 'translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-6">
          {/* Logo & Mobile Close Button */}
          <div className="flex items-center justify-between pb-5 border-b border-slate-800">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-display text-base font-bold shadow-md shadow-indigo-600/30 shrink-0">
                {showroomCode}
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-base font-bold tracking-wide text-white leading-tight truncate">
                  {showroomName}
                </h1>
                <span className="text-[10px] uppercase tracking-[0.2em] text-indigo-400 font-bold block mt-0.5">
                  Showroom Owner
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="md:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Close Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Current Date & Time Clock in Sidebar */}
          <div className="mt-4">
            <LiveClock variant="dark" showSeconds={false} className="w-full justify-center text-[11px]" />
          </div>

          {/* Navigation */}
          <nav className="mt-7 space-y-2">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center justify-between px-4 py-3 rounded-2xl text-xs font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4 stroke-[2]" />
                    <span>{item.name}</span>
                  </div>
                  {isActive && <ChevronRight className="w-3.5 h-3.5 text-white/80" />}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer / Floor Tablet Link & Admin Profile */}
        <div className="p-6 border-t border-slate-800 space-y-3">
          {showroom && (
            <button
              type="button"
              onClick={() => setIsVaultModalOpen(true)}
              className={`w-full flex items-center justify-between px-4 py-2.5 rounded-2xl border text-xs font-bold transition ${
                isUnlocked
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : needsUnlock
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
              }`}
            >
              <div className="flex items-center gap-2">
                {isUnlocked ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : needsUnlock ? (
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <KeyRound className="w-4 h-4 text-indigo-400 shrink-0" />
                )}
                <span>
                  {isUnlocked
                    ? 'E2EE Privacy Active'
                    : needsUnlock
                    ? 'Unlock Privacy Vault'
                    : 'Initializing E2EE...'}
                </span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 opacity-60" />
            </button>
          )}

          <a
            href="/api/auth/owner-to-sales"
            className="flex items-center justify-between px-4 py-3 rounded-2xl border border-slate-700/80 bg-slate-800/40 hover:bg-slate-800 text-xs font-semibold text-slate-300 transition"
          >
            <div className="flex items-center gap-2.5">
              <Tablet className="w-4 h-4 text-indigo-400" />
              <span>Open Sales Screen</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 opacity-50" />
          </a>

          {adminSession && (
            <div className="pt-2 flex items-center justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{adminSession.name}</span>
                </div>
                <span className="text-[10px] text-slate-400 capitalize block tracking-wider mt-0.5">
                  Showroom Owner
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                title="Lock Dashboard"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* 4. Main Executive View Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto overflow-x-hidden">
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {unlockedThisMount && adminSession ? (
            <div className="space-y-4 sm:space-y-6">
              <SubscriptionExpiryBanner showroom={showroom} daysRemaining={daysRemaining} />
              {showroom && autoActivatedBanner && isUnlocked && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 shadow-2xs">
                  <div className="flex items-center gap-2.5 text-xs font-medium">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>End-to-End Privacy Active:</strong> Customer names and WhatsApp numbers are automatically
                      encrypted in your browser before saving. Download a backup Recovery Key or set a custom passphrase
                      anytime.
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoActivatedBanner(false);
                        setIsVaultModalOpen(true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                    >
                      Backup Key / Passphrase
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoActivatedBanner(false)}
                      className="px-2 py-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              {showroom && needsUnlock && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 shadow-2xs">
                  <div className="flex items-center gap-2.5 text-xs font-medium">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>Zero-Knowledge Vault Locked:</strong> Customer names and WhatsApp numbers are encrypted
                      on this browser. Unlock once with your Owner Passphrase to inspect records.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsVaultModalOpen(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 transition"
                  >
                    Unlock Vault
                  </button>
                </div>
              )}
              {children}
            </div>
          ) : null}
        </main>
      </div>

      {showroom && (
        <PrivacyVaultModal
          isOpen={isVaultModalOpen}
          onClose={() => setIsVaultModalOpen(false)}
          showroom={showroom}
          mode="admin"
          vaultKey={vaultKey}
          onStoreKey={storeKeyOnDevice}
          onLockDevice={lockThisDevice}
          onShowroomUpdated={() => router.refresh()}
        />
      )}
    </div>
  );
}
