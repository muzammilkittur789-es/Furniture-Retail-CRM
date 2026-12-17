'use client';

import React, { useEffect, useState, useTransition, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ShowroomConfig } from '@/lib/types/database';
import { evaluateExpiryCountdown } from '@/lib/subscription/dates';
import {
  verifySuperAdminPinAction,
  logoutSuperAdminAction,
  fetchSuperAdminOverviewAction,
  createTrialShowroomAction,
  updateShowroomStatusAction,
  regenerateShowroomSlugAction,
  deleteShowroomAction,
  PlanActionType,
} from '@/app/super-admin/actions';
import {
  ShieldCheck,
  Database,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  Clock,
  PauseCircle,
  PlayCircle,
  MessageCircle,
  Sparkles,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface SuperAdminClientProps {
  initialShowrooms: ShowroomConfig[];
  initialHealth: {
    envConfigured: boolean;
    tablesReady: boolean;
    showroomCount: number;
    error?: string;
  };
  initialUnlocked?: boolean;
  gateKey?: string;
  initialServerNowMs?: number;
}

const PLAN_ACTION_META: Record<
  PlanActionType,
  {
    title: string;
    badge: string;
    description: string;
    confirmLabel: string;
    tone: 'amber' | 'emerald' | 'slate' | 'rose';
  }
> = {
  trial_7d: {
    title: 'Activate 7-Day Free Trial',
    badge: '7d Trial',
    description: 'Sets this showroom to Trial access for 7 days starting today.',
    confirmLabel: 'Activate 7d Trial',
    tone: 'amber',
  },
  trial_15d: {
    title: 'Activate 15-Day Free Trial',
    badge: '15d Trial',
    description: 'Sets this showroom to Trial access for 15 days starting today.',
    confirmLabel: 'Activate 15d Trial',
    tone: 'amber',
  },
  extend_trial_15d: {
    title: 'Extend 15-Day Free Trial',
    badge: '15d Trial',
    description: 'Extends Trial access for 15 days starting today.',
    confirmLabel: 'Extend 15d Trial',
    tone: 'amber',
  },
  activate_30d: {
    title: 'Activate 1 Month Plan (30 Days)',
    badge: '1M (30d)',
    description: 'Activates full Paid Plan access for 30 days starting today.',
    confirmLabel: 'Activate 1M Plan',
    tone: 'emerald',
  },
  activate_90d: {
    title: 'Activate 3 Months Plan (90 Days)',
    badge: '3M (90d)',
    description: 'Activates full Paid Plan access for 90 days starting today.',
    confirmLabel: 'Activate 3M Plan',
    tone: 'emerald',
  },
  activate_180d: {
    title: 'Activate 6 Months Plan (180 Days)',
    badge: '6M (180d)',
    description: 'Activates full Paid Plan access for 180 days starting today.',
    confirmLabel: 'Activate 6M Plan',
    tone: 'emerald',
  },
  activate_365d: {
    title: 'Activate 1 Year Plan (365 Days)',
    badge: '1Y (365d)',
    description: 'Activates full Paid Plan access for 365 days starting today.',
    confirmLabel: 'Activate 1Y Plan',
    tone: 'slate',
  },
  custom: {
    title: 'Activate Custom Duration Plan',
    badge: 'Custom',
    description: 'Enter any custom number of days (1–3650) starting today.',
    confirmLabel: 'Activate Custom Plan',
    tone: 'indigo' as any,
  },
  pause: {
    title: 'Pause Showroom Access',
    badge: 'Pause',
    description:
      'Immediately locks the Sales Floor and Admin Dashboard for this showroom while preserving their saved plan dates. You can Resume anytime.',
    confirmLabel: 'Yes, Pause Showroom',
    tone: 'rose',
  },
  resume: {
    title: 'Resume Showroom Access',
    badge: 'Resume',
    description:
      'Unlocks this showroom immediately and restores its saved subscription plan (or grants a 15-day trial if no prior date was stored).',
    confirmLabel: 'Yes, Resume Showroom',
    tone: 'emerald',
  },
};

function buildClientWhatsappUrl(
  sr: ShowroomConfig,
  daysLeft: number | null,
  isExpired: boolean,
  isPaused: boolean,
  expiryDateFormatted: string | null
): { url: string; isUrgent: boolean } | null {
  const digits = (sr.whatsapp_number || sr.phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;

  const planLabel =
    sr.plan_name ||
    (sr.subscription_status === 'trial' ? 'Free Trial' : 'Furniture OS Subscription');

  const isUrgent = !isPaused && daysLeft !== null && daysLeft <= 3;

  if (isUrgent) {
    const timingText = isExpired
      ? `has expired${expiryDateFormatted ? ` (${expiryDateFormatted})` : ''}`
      : daysLeft === 0
      ? `expires today${expiryDateFormatted ? ` (${expiryDateFormatted})` : ''}`
      : daysLeft === 1
      ? `expires in 1 day${expiryDateFormatted ? ` (${expiryDateFormatted})` : ''}`
      : `is expiring in ${daysLeft} days${expiryDateFormatted ? ` (${expiryDateFormatted})` : ''}`;

    const msg =
      `Hello ${sr.owner_name || 'Showroom Owner'},\n\n` +
      `Friendly reminder from *Furniture OS*: your *${planLabel}* for *${sr.name}* ${timingText}.\n\n` +
      `Please renew your plan at your earliest convenience so your Sales Floor, Quotations, and Admin Dashboard continue running smoothly without interruption.\n\n` +
      `Reply here if you'd like to activate 1M / 3M / 6M / 1Y or custom-day renewal right away!`;

    return { url: `https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`, isUrgent: true };
  }

  const msg =
    `Hello ${sr.owner_name || 'Showroom Owner'},\n\n` +
    `Checking in from *Furniture OS* regarding *${sr.name}* (${isPaused ? 'Currently Paused' : planLabel}). ` +
    `Let us know if you need any help with your showroom quotes, branding, or plan renewal!`;

  return { url: `https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`, isUrgent: false };
}

export function SuperAdminClient({
  initialShowrooms,
  initialHealth,
  initialUnlocked = false,
  gateKey = '',
  initialServerNowMs,
}: SuperAdminClientProps) {
  const router = useRouter();
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [showrooms, setShowrooms] = useState<ShowroomConfig[]>(initialShowrooms);
  const [health, setHealth] = useState(initialHealth);
  const [isPending, startTransition] = useTransition();
  const [nowTick, setNowTick] = useState<number>(() => initialServerNowMs ?? 0);

  useEffect(() => {
    setShowrooms(initialShowrooms);
  }, [initialShowrooms]);

  useEffect(() => {
    const syncNow = () => setNowTick(Date.now());
    syncNow();

    const interval = setInterval(syncNow, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // New Trial Form State
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [ownerPin, setOwnerPin] = useState('1234');
  const [selectedPlan, setSelectedPlan] = useState<
    Exclude<PlanActionType, 'pause' | 'resume' | 'extend_trial_15d'>
  >('trial_15d');
  const [formCustomDays, setFormCustomDays] = useState<number>(45);
  const [formCustomIsTrial, setFormCustomIsTrial] = useState<boolean>(false);
  const [modalCustomDays, setModalCustomDays] = useState<number>(45);
  const [modalCustomIsTrial, setModalCustomIsTrial] = useState<boolean>(false);
  const [confirmPlanChange, setConfirmPlanChange] = useState<{
    showroom: ShowroomConfig;
    action: PlanActionType;
  } | null>(null);
  const [confirmRotateShowroom, setConfirmRotateShowroom] = useState<ShowroomConfig | null>(null);
  const [seedCatalog, setSeedCatalog] = useState(true);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'trial' | 'attention'>('all');
  const [sortByExpiry, setSortByExpiry] = useState(true);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [slugSecretSuffix, setSlugSecretSuffix] = useState(() => generateRandomSlugToken());

  const showCloudNotice = (msg: string) => {
    setCloudNotice(msg);
    setTimeout(() => {
      setCloudNotice((curr) => (curr === msg ? null : curr));
    }, 6000);
  };

  function generateRandomSlugToken(): string {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint8Array(6);
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
      return out;
    }
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    startTransition(async () => {
      const res = await verifySuperAdminPinAction(pinInput, gateKey);
      if (res.success) {
        if (typeof window !== 'undefined' && window.location.search.includes('key=')) {
          window.history.replaceState({}, '', '/super-admin');
        }
        const fresh = await fetchSuperAdminOverviewAction();
        setShowrooms(fresh.showrooms);
        setHealth(fresh.health);
        setUnlocked(true);
        setPinInput('');
      } else {
        setPinError(res.error || 'Incorrect PIN.');
      }
    });
  };

  const refreshData = () => {
    startTransition(async () => {
      const fresh = await fetchSuperAdminOverviewAction();
      setShowrooms(fresh.showrooms);
      setHealth(fresh.health);
      if (fresh.health.tablesReady) {
        showCloudNotice(
          `Supabase Cloud Connected (${fresh.health.showroomCount} showroom workspaces saved permanently)`
        );
      }
    });
  };

  const handleNameChange = (val: string) => {
    setName(val);
    const baseSlug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 22);
    setSlug(baseSlug ? `${baseSlug}-${slugSecretSuffix}` : '');
  };

  const handleCreateTrial = (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);

    if (!/^\d{4}$/.test(ownerPin)) {
      setFormMsg({ type: 'err', text: 'Initial Owner PIN must be exactly 4 digits.' });
      return;
    }

    const planDaysMap: Record<
      Exclude<PlanActionType, 'pause' | 'resume' | 'extend_trial_15d' | 'custom'>,
      number
    > = {
      trial_7d: 7,
      trial_15d: 15,
      activate_30d: 30,
      activate_90d: 90,
      activate_180d: 180,
      activate_365d: 365,
    };

    const resolvedDays =
      selectedPlan === 'custom'
        ? Math.max(1, Math.min(3650, Math.floor(Number(formCustomDays) || 30)))
        : planDaysMap[selectedPlan];

    startTransition(async () => {
      const res = await createTrialShowroomAction({
        name,
        slug,
        ownerName,
        phone,
        ownerPin,
        trialDays: resolvedDays,
        planType: selectedPlan,
        customIsTrial: selectedPlan === 'custom' ? formCustomIsTrial : undefined,
        seedStarterCatalog: seedCatalog,
      });

      if (res.success && res.showroom) {
        const nextCount = showrooms.length + 1;
        setShowrooms((prev) => [...prev, res.showroom!]);
        setHealth((prev) => ({ ...prev, showroomCount: nextCount }));
        if (health.tablesReady) {
          showCloudNotice(
            `Supabase Cloud Connected (${nextCount} showroom workspaces saved permanently)`
          );
        }
        setFormMsg({
          type: 'ok',
          text: `Workspace created for "${res.showroom.name}" (${res.showroom.plan_name})! Share link: /s/${res.showroom.slug} (Owner PIN: ${ownerPin})`,
        });
        setName('');
        setSlug('');
        setSlugSecretSuffix(generateRandomSlugToken());
        setOwnerName('');
        setPhone('');
      } else {
        setFormMsg({ type: 'err', text: res.error || 'Could not create showroom workspace.' });
      }
    });
  };

  const handleDeleteShowroom = (sr: ShowroomConfig) => {
    if (sr.id === 'alishan-showroom-001' || sr.slug === 'alishan') return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Permanently delete showroom workspace "${sr.name}" (/s/${sr.slug})?`)
    ) {
      return;
    }

    startTransition(async () => {
      const res = await deleteShowroomAction(sr.id);
      if (res.success) {
        setShowrooms((prev) => prev.filter((item) => item.id !== sr.id));
      } else {
        alert(res.error || 'Could not delete showroom.');
      }
    });
  };

  const handleRotateSlug = (sr: ShowroomConfig) => {
    setConfirmRotateShowroom(sr);
  };

  const executeRotateSlug = (sr: ShowroomConfig) => {
    startTransition(async () => {
      const res = await regenerateShowroomSlugAction(sr.id);
      if (res.success && res.showroom) {
        const updated = res.showroom;
        setShowrooms((prev) =>
          prev.map((item) => (item.id === sr.id ? updated : item))
        );
        setCopiedId((curr) => (curr === sr.id ? null : curr));
        setConfirmRotateShowroom(null);
        showCloudNotice(
          `URL rotated for "${updated.name}" → /s/${updated.slug} (updated across links, sessions & 10 PM reports)`
        );
        router.refresh();
      } else {
        setConfirmRotateShowroom(null);
        alert(res.error || 'Could not generate new secret link.');
      }
    });
  };

  const statsAndFilteredShowrooms = useMemo(() => {
    let paidCount = 0;
    let trialCount = 0;
    let attentionCount = 0;

    const referenceNow = nowTick || Date.now();
    const enriched = showrooms.map((sr) => {
      const isPaid = sr.subscription_status === 'active';
      const isPaused = sr.subscription_status === 'paused';
      const activeEndIso = isPaid ? sr.plan_ends_at : sr.trial_ends_at;
      const countdown = evaluateExpiryCountdown(activeEndIso, referenceNow);
      const isExpired = countdown.isExpired;
      const daysLeft = countdown.daysLeft;
      const msLeft = countdown.msLeft;
      const isExpiringSoon = !isExpired && daysLeft !== null && daysLeft <= 3;
      const expiryDateFormatted = activeEndIso
        ? new Date(activeEndIso).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })
        : null;

      if (isPaused || isExpired || isExpiringSoon) attentionCount += 1;
      if (isPaid && !isPaused) paidCount += 1;
      else if (sr.subscription_status === 'trial') trialCount += 1;

      return { sr, isPaid, isPaused, isExpired, daysLeft, isExpiringSoon, expiryDateFormatted, msLeft };
    });

    const q = searchQuery.trim().toLowerCase();
    const filtered = enriched
      .filter(({ sr, isPaid, isPaused, isExpired, isExpiringSoon }) => {
        if (statusFilter === 'paid' && (!isPaid || isPaused)) return false;
        if (statusFilter === 'trial' && sr.subscription_status !== 'trial') return false;
        if (statusFilter === 'attention' && !(isPaused || isExpired || isExpiringSoon)) return false;
        if (!q) return true;
        return (
          sr.name.toLowerCase().includes(q) ||
          sr.slug.toLowerCase().includes(q) ||
          sr.owner_name.toLowerCase().includes(q) ||
          sr.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (!sortByExpiry) return 0;
        const scoreA = a.isPaused ? -1 : a.msLeft ?? Number.MAX_SAFE_INTEGER;
        const scoreB = b.isPaused ? -1 : b.msLeft ?? Number.MAX_SAFE_INTEGER;
        return scoreA - scoreB;
      });

    return {
      totalCount: showrooms.length,
      paidCount,
      trialCount,
      attentionCount,
      filtered,
    };
  }, [showrooms, searchQuery, statusFilter, sortByExpiry, nowTick]);

  const executeStatusChange = (
    showroomId: string,
    action: PlanActionType,
    customOpts?: { days: number; isTrial?: boolean }
  ) => {
    startTransition(async () => {
      const res = await updateShowroomStatusAction(showroomId, action, customOpts);
      if (res.success && res.showroom) {
        setShowrooms((prev) =>
          prev.map((s) => (s.id === showroomId ? res.showroom! : s))
        );
        setConfirmPlanChange(null);
      } else {
        setConfirmPlanChange(null);
        alert(res.error || 'Failed to update status.');
      }
    });
  };

  const handleStatusChange = (showroom: ShowroomConfig, action: PlanActionType) => {
    if (action === 'custom') {
      setModalCustomDays(45);
      setModalCustomIsTrial(false);
    }
    setConfirmPlanChange({ showroom, action });
  };

  const handleCopyLink = (srSlug: string, id: string) => {
    const fullUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/s/${srSlug}`
        : `/s/${srSlug}`;
    navigator.clipboard?.writeText(fullUrl);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="max-w-sm w-full bg-slate-900 border border-slate-800 rounded-3xl p-7 space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-bold text-lg">SaaS Founder Console</h1>
              <p className="text-xs text-slate-400">Create trials & manage paid clients</p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 block">
              Master Admin PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter Master PIN"
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-center text-lg tracking-widest focus:outline-none focus:border-indigo-500"
            />
            {pinError && <p className="text-xs text-rose-400 font-medium">{pinError}</p>}
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm transition cursor-pointer disabled:opacity-50"
          >
            {isPending ? 'Verifying...' : 'Unlock Founder Console'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 text-white rounded-3xl p-6 shadow-xl">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-indigo-400 font-bold block">
              Furniture OS Multi-Tenant Control
            </span>
            <h1 className="text-2xl sm:text-3xl font-display font-extrabold mt-0.5">
              Client Trials &amp; Subscriptions
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Create branded showroom trials in 10 seconds and convert clients from Trial to Paid with 1 click.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshData}
              disabled={isPending}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold border border-slate-700 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isPending ? 'animate-spin' : ''}`} />
              <span>Refresh Cloud Status</span>
            </button>
            <button
              type="button"
              onClick={() => {
                startTransition(async () => {
                  await logoutSuperAdminAction();
                  setUnlocked(false);
                  setShowrooms([]);
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 text-xs font-bold border border-rose-800/70 transition cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          </div>
        </div>

        {/* Ephemeral Supabase Sync Notification Toast (appears after adding client or manual status refresh) */}
        {cloudNotice && (
          <div className="fixed top-4 right-4 z-50 max-w-md rounded-2xl p-3.5 pr-4 border bg-emerald-50 border-emerald-200 text-emerald-950 shadow-xl flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="text-xs font-bold flex items-center gap-2 min-w-0">
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>{cloudNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setCloudNotice(null)}
              className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-700 transition cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Only show permanent banner if Supabase is disconnected / misconfigured */}
        {!health.tablesReady && (
          <div className="rounded-2xl p-4 border flex items-start gap-3 bg-amber-50 border-amber-300 text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold flex items-center gap-2">
                <Database className="w-3.5 h-3.5" />
                <span>Supabase Setup Incomplete — Currently Running in Local Fallback Mode</span>
              </div>
              <p className="text-amber-900 leading-relaxed">
                {health.error}{' '}
                Make sure you have: (1) Pasted your secret <code className="font-mono bg-amber-100 px-1 rounded">SUPABASE_SERVICE_ROLE_KEY</code> in <code className="font-mono bg-amber-100 px-1 rounded">.env.local</code> (and Vercel), and (2) Run <code className="font-mono bg-amber-100 px-1 rounded">supabase/schema.sql</code> in Supabase SQL Editor.
              </p>
            </div>
          </div>
        )}

        {/* Create New Branded Trial Showroom */}
        <form
          onSubmit={handleCreateTrial}
          className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
                Launch New Showroom Trial
              </h2>
              <p className="text-xs text-slate-500">
                Creates an isolated workspace with their own showroom name, owner PIN, and shareable link.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Showroom Name *
              </label>
              <input
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Royal Oak Furnitures"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Workspace URL Code *
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 overflow-hidden focus-within:border-indigo-600">
                <span className="px-2.5 py-2.5 bg-slate-100 text-xs font-mono text-slate-500 border-r border-slate-200">
                  /s/
                </span>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="royal-oak"
                  className="w-full px-3 py-2.5 text-sm font-mono focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Owner Name *
              </label>
              <input
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Imran Khan"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Showroom WhatsApp / Phone *
              </label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Initial Owner PIN (4 digits)
              </label>
              <input
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="1234"
                maxLength={4}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Subscription Plan
              </label>
              <select
                value={selectedPlan}
                onChange={(e) =>
                  setSelectedPlan(
                    e.target.value as Exclude<PlanActionType, 'pause' | 'resume' | 'extend_trial_15d'>
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="trial_7d">7 Days Trial</option>
                <option value="trial_15d">15 Days Trial</option>
                <option value="activate_30d">1 Month (30 Days)</option>
                <option value="activate_90d">3 Months (90 Days)</option>
                <option value="activate_180d">6 Months (180 Days)</option>
                <option value="activate_365d">1 Year (365 Days)</option>
                <option value="custom">Custom Days Plan</option>
              </select>
            </div>
          </div>

          {selectedPlan === 'custom' && (
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                  Custom Duration (Days) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={formCustomDays}
                  onChange={(e) => setFormCustomDays(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))}
                  placeholder="e.g. 45"
                  className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                  Plan Type
                </label>
                <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-indigo-200">
                  <button
                    type="button"
                    onClick={() => setFormCustomIsTrial(false)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      !formCustomIsTrial
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Paid Plan
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormCustomIsTrial(true)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      formCustomIsTrial
                        ? 'bg-amber-500 text-slate-950 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Trial Plan
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={seedCatalog}
                onChange={(e) => setSeedCatalog(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Pre-fill with 4 sample furniture items so they can test quotes immediately</span>
            </label>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-indigo-600/20 transition cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>
                {selectedPlan.startsWith('trial') || (selectedPlan === 'custom' && formCustomIsTrial)
                  ? 'Create Trial Showroom'
                  : 'Launch Paid Showroom'}
              </span>
            </button>
          </div>

          {formMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold ${
                formMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {formMsg.text}
            </div>
          )}
        </form>

        {/* Fleet Metrics + Search/Filter for 500+ Clients */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`text-left p-4 rounded-2xl border transition cursor-pointer ${
              statusFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-[11px] font-bold opacity-70 uppercase tracking-wider">Total Clients</div>
            <div className="text-2xl font-display font-extrabold mt-0.5">{statsAndFilteredShowrooms.totalCount}</div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('paid')}
            className={`text-left p-4 rounded-2xl border transition cursor-pointer ${
              statusFilter === 'paid'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-[11px] font-bold opacity-70 uppercase tracking-wider">Paid Active</div>
            <div className="text-2xl font-display font-extrabold mt-0.5">{statsAndFilteredShowrooms.paidCount}</div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('trial')}
            className={`text-left p-4 rounded-2xl border transition cursor-pointer ${
              statusFilter === 'trial'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-[11px] font-bold opacity-70 uppercase tracking-wider">On Trial</div>
            <div className="text-2xl font-display font-extrabold mt-0.5">{statsAndFilteredShowrooms.trialCount}</div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('attention')}
            className={`text-left p-4 rounded-2xl border transition cursor-pointer ${
              statusFilter === 'attention'
                ? 'bg-rose-700 text-white border-rose-700'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-[11px] font-bold opacity-70 uppercase tracking-wider">Needs Attention</div>
            <div className="text-2xl font-display font-extrabold mt-0.5">{statsAndFilteredShowrooms.attentionCount}</div>
          </button>
        </div>

        {/* Active Showrooms List */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-slate-900">
              Showrooms ({statsAndFilteredShowrooms.filtered.length}
              {statusFilter !== 'all' || searchQuery ? ` of ${showrooms.length}` : ''})
            </h2>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSortByExpiry((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${
                  sortByExpiry
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                {sortByExpiry ? 'Sorted: Expiring Soonest' : 'Sort: Default Order'}
              </button>
              <div className="relative flex-1 sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, /slug, owner, phone..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {statsAndFilteredShowrooms.filtered.map(({ sr, isPaid, isPaused, isExpired, daysLeft, isExpiringSoon, expiryDateFormatted }) => {
              const countdownText = isPaused
                ? 'Paused (Access Locked)'
                : daysLeft === null
                ? 'Lifetime Plan • Unlimited'
                : isExpired
                ? `0 days left — EXPIRED${expiryDateFormatted ? ` (${expiryDateFormatted})` : ''}`
                : daysLeft === 0
                ? `Expires today${expiryDateFormatted ? ` • Ends ${expiryDateFormatted}` : ''}`
                : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left${
                    expiryDateFormatted ? ` • Ends ${expiryDateFormatted}` : ''
                  }`;

              return (
                <div
                  key={sr.id}
                  className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs hover:shadow-md hover:border-slate-300/80 transition-all space-y-4"
                >
                  {/* Top Row: Showroom Identity + Status Countdown & Quick URL Tools */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    {/* Left: Brand Avatar, Name, Encryption Badge & Metadata */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0 shadow-xs">
                        {sr.short_code}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 leading-snug">
                            {sr.name}
                          </h3>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1 shrink-0">
                            <ShieldCheck className="w-3 h-3" />
                            <span>DB Encrypted</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600">
                          <span>
                            Owner: <strong className="text-slate-800">{sr.owner_name}</strong>
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="font-mono text-slate-600">+91 {sr.phone}</span>
                          <span className="text-slate-300">•</span>
                          <code className="px-2 py-0.5 rounded-lg bg-slate-100 text-indigo-700 font-mono text-[11px] font-semibold break-all">
                            /s/{sr.slug}
                          </code>
                        </div>
                      </div>
                    </div>

                    {/* Right: Subscription Plan + Days Remaining + Workspace Link Actions */}
                    <div className="flex flex-col sm:flex-row lg:flex-col lg:items-end justify-between gap-2.5 shrink-0">
                      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        <span
                          className={`text-[11px] font-bold px-3 py-1 rounded-xl border ${
                            isPaused || isExpired
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : isPaid
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isPaused
                            ? 'Paused'
                            : isPaid
                            ? sr.plan_name || 'Paid Plan'
                            : sr.plan_name || 'Free Trial'}
                        </span>

                        <span
                          className={`text-[11px] font-extrabold px-3 py-1 rounded-xl inline-flex items-center gap-1.5 ${
                            isPaused || isExpired
                              ? 'bg-rose-600 text-white'
                              : isExpiringSoon
                              ? 'bg-amber-500 text-white animate-pulse'
                              : 'bg-slate-900 text-white'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{countdownText}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(sr.slug, sr.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                        >
                          {copiedId === sr.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>

                        <a
                          href={`/s/${sr.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200 transition"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        {(() => {
                          const waInfo = buildClientWhatsappUrl(
                            sr,
                            daysLeft,
                            isExpired,
                            isPaused,
                            expiryDateFormatted
                          );
                          if (!waInfo) return null;
                          return (
                            <a
                              href={waInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-2xs ${
                                waInfo.isUrgent
                                  ? isExpired || (daysLeft !== null && daysLeft <= 1)
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                              }`}
                              title={
                                waInfo.isUrgent
                                  ? `Send urgent WhatsApp renewal reminder to +91 ${sr.whatsapp_number || sr.phone}`
                                  : `Message showroom owner on WhatsApp (+91 ${sr.whatsapp_number || sr.phone})`
                              }
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{waInfo.isUrgent ? 'WhatsApp Reminder' : 'WhatsApp'}</span>
                            </a>
                          );
                        })()}

                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRotateSlug(sr)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                          title="Generate unguessable secret /s/... link for this showroom"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Rotate URL</span>
                        </button>

                        {sr.id !== 'alishan-showroom-001' && sr.slug !== 'alishan' && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteShowroom(sr)}
                            className="inline-flex items-center justify-center p-1.5 rounded-xl bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-500 transition cursor-pointer disabled:opacity-50"
                            title="Delete Test / Cancelled Showroom"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Row: Organized Subscription Plan Switcher */}
                  <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                        Set / Renew Plan:
                      </span>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'trial_7d')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <span>7d Trial</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'trial_15d')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-100/80 hover:bg-amber-200 text-amber-950 border border-amber-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <span>15d Trial</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'activate_30d')}
                        className="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        1M (30d)
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'activate_90d')}
                        className="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        3M (90d)
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'activate_180d')}
                        className="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        6M (180d)
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'activate_365d')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>1Y (365d)</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr, 'custom')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <Clock className="w-3 h-3" />
                        <span>Custom Days</span>
                      </button>
                    </div>

                    {sr.id !== 'alishan-showroom-001' && sr.slug !== 'alishan' && (
                      isPaused ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStatusChange(sr, 'resume')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-500 text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50 ml-auto"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStatusChange(sr, 'pause')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer disabled:opacity-50 ml-auto"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Subscription / Pause / Resume Confirmation Modal */}
      {confirmPlanChange && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isPending && setConfirmPlanChange(null)}
        >
          <div
            className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const meta = PLAN_ACTION_META[confirmPlanChange.action];
              const sr = confirmPlanChange.showroom;
              const isCustomAction = confirmPlanChange.action === 'custom';
              const safeCustomDays = Math.max(
                1,
                Math.min(3650, Math.floor(Number(modalCustomDays) || 1))
              );
              const previewEndDate = isCustomAction
                ? new Date(Date.now() + safeCustomDays * 24 * 60 * 60 * 1000).toLocaleDateString(
                    'en-IN',
                    { day: 'numeric', month: 'short', year: 'numeric' }
                  )
                : '';

              const confirmBtnStyles =
                meta.tone === 'rose'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : meta.tone === 'amber'
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  : meta.tone === 'slate'
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : (meta.tone as string) === 'indigo'
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white';

              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Confirm Action
                      </span>
                      <h3 className="font-display font-extrabold text-lg text-slate-900">
                        {meta.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setConfirmPlanChange(null)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                      aria-label="Cancel confirmation"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Showroom</span>
                      <span className="font-bold text-slate-900">{sr.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Workspace</span>
                      <code className="text-[11px] font-mono text-indigo-700">/s/{sr.slug}</code>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Current Plan</span>
                      <span className="font-semibold text-slate-700">
                        {sr.subscription_status === 'paused' ? 'Paused' : sr.plan_name}
                      </span>
                    </div>
                  </div>

                  {isCustomAction ? (
                    <div className="space-y-3 p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200">
                      <div>
                        <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                          Number of Days (1 – 3650)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={3650}
                          value={modalCustomDays}
                          onChange={(e) =>
                            setModalCustomDays(
                              Math.max(1, Math.min(3650, Number(e.target.value) || 1))
                            )
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-indigo-900 block mb-1">
                          Plan Classification
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-indigo-200">
                          <button
                            type="button"
                            onClick={() => setModalCustomIsTrial(false)}
                            className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                              !modalCustomIsTrial
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Paid Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => setModalCustomIsTrial(true)}
                            className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                              modalCustomIsTrial
                                ? 'bg-amber-500 text-slate-950 shadow-2xs'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Trial Plan
                          </button>
                        </div>
                      </div>

                      <p className="text-[11px] font-semibold text-indigo-800">
                        Grants <strong>{safeCustomDays}</strong>{' '}
                        {safeCustomDays === 1 ? 'day' : 'days'} (Ends {previewEndDate}).
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {meta.description}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setConfirmPlanChange(null)}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        executeStatusChange(
                          sr.id,
                          confirmPlanChange.action,
                          isCustomAction
                            ? { days: safeCustomDays, isTrial: modalCustomIsTrial }
                            : undefined
                        )
                      }
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50 ${confirmBtnStyles}`}
                    >
                      {isPending
                        ? 'Updating...'
                        : isCustomAction
                        ? `Activate ${safeCustomDays}d Plan`
                        : meta.confirmLabel}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Confirm Rotate URL Modal */}
      {confirmRotateShowroom && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isPending && setConfirmRotateShowroom(null)}
        >
          <div
            className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Rotate Secret URL
                </span>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  Generate New Link for {confirmRotateShowroom.name}?
                </h3>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmRotateShowroom(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                aria-label="Cancel rotate"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Current Link (will stop working)</span>
                <code className="text-[11px] font-mono text-rose-700 bg-rose-50 px-2 py-0.5 rounded">
                  /s/{confirmRotateShowroom.slug}
                </code>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Catalog, Staff, Quotes &amp; Reports</span>
                <span className="font-bold text-emerald-700">100% Preserved &amp; Auto-Updated</span>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              The old URL will immediately return 404 for security. Super Admin quick links, active showroom sessions, renewal reminders, and nightly 10 PM reports will automatically switch to the new URL.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmRotateShowroom(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => executeRotateSlug(confirmRotateShowroom)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPending ? 'animate-spin' : ''}`} />
                <span>{isPending ? 'Rotating...' : 'Rotate Secret Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
