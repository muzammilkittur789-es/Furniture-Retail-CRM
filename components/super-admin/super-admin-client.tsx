'use client';

import React, { useState, useTransition } from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import {
  verifySuperAdminPinAction,
  logoutSuperAdminAction,
  fetchSuperAdminOverviewAction,
  createTrialShowroomAction,
  updateShowroomStatusAction,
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
  Sparkles,
  Lock,
  RefreshCw,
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
}

export function SuperAdminClient({
  initialShowrooms,
  initialHealth,
  initialUnlocked = false,
}: SuperAdminClientProps) {
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [showrooms, setShowrooms] = useState<ShowroomConfig[]>(initialShowrooms);
  const [health, setHealth] = useState(initialHealth);
  const [isPending, startTransition] = useTransition();

  // New Trial Form State
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [ownerPin, setOwnerPin] = useState('1234');
  const [selectedPlan, setSelectedPlan] = useState<
    Exclude<PlanActionType, 'pause' | 'extend_trial_14d'>
  >('trial_14d');
  const [seedCatalog, setSeedCatalog] = useState(true);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    startTransition(async () => {
      const res = await verifySuperAdminPinAction(pinInput);
      if (res.success) {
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
    });
  };

  const handleNameChange = (val: string) => {
    setName(val);
    const autoSlug = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    setSlug(autoSlug);
  };

  const handleCreateTrial = (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    const planDaysMap: Record<Exclude<PlanActionType, 'pause' | 'extend_trial_14d'>, number> = {
      trial_7d: 7,
      trial_14d: 14,
      activate_30d: 30,
      activate_90d: 90,
      activate_180d: 180,
      activate_365d: 365,
    };

    startTransition(async () => {
      const res = await createTrialShowroomAction({
        name,
        slug,
        ownerName,
        phone,
        ownerPin,
        trialDays: planDaysMap[selectedPlan],
        planType: selectedPlan,
        seedStarterCatalog: seedCatalog,
      });

      if (res.success && res.showroom) {
        setShowrooms((prev) => [...prev, res.showroom!]);
        setFormMsg({
          type: 'ok',
          text: `Workspace created for "${res.showroom.name}" (${res.showroom.plan_name})! Share link: /s/${res.showroom.slug} (Owner PIN: ${ownerPin})`,
        });
        setName('');
        setSlug('');
        setOwnerName('');
        setPhone('');
      } else {
        setFormMsg({ type: 'err', text: res.error || 'Could not create showroom workspace.' });
      }
    });
  };

  const handleStatusChange = (showroomId: string, action: PlanActionType) => {
    startTransition(async () => {
      const res = await updateShowroomStatusAction(showroomId, action);
      if (res.success && res.showroom) {
        setShowrooms((prev) =>
          prev.map((s) => (s.id === showroomId ? res.showroom! : s))
        );
      } else {
        alert(res.error || 'Failed to update status.');
      }
    });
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
              ShowroomOS Multi-Tenant Control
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

        {/* Supabase Connection Status Card */}
        <div
          className={`rounded-2xl p-4 border flex items-start gap-3 ${
            health.tablesReady
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          {health.tablesReady ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="text-xs space-y-1">
            <div className="font-bold flex items-center gap-2">
              <Database className="w-3.5 h-3.5" />
              <span>
                {health.tablesReady
                  ? `Supabase Cloud Connected (${health.showroomCount} showroom workspaces saved permanently)`
                  : 'Supabase Setup Incomplete — Currently Running in Local Fallback Mode'}
              </span>
            </div>
            {!health.tablesReady && (
              <p className="text-amber-900 leading-relaxed">
                {health.error}{' '}
                Make sure you have: (1) Pasted your secret <code className="font-mono bg-amber-100 px-1 rounded">SUPABASE_SERVICE_ROLE_KEY</code> in <code className="font-mono bg-amber-100 px-1 rounded">.env.local</code> (and Vercel), and (2) Run <code className="font-mono bg-amber-100 px-1 rounded">supabase/schema.sql</code> in Supabase SQL Editor.
              </p>
            )}
          </div>
        </div>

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
                    e.target.value as Exclude<PlanActionType, 'pause' | 'extend_trial_14d'>
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="trial_7d">7 Days Trial</option>
                <option value="trial_14d">14 Days Trial</option>
                <option value="activate_30d">1 Month (30 Days)</option>
                <option value="activate_90d">3 Months (90 Days)</option>
                <option value="activate_180d">6 Months (180 Days)</option>
                <option value="activate_365d">1 Year (365 Days)</option>
              </select>
            </div>
          </div>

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
              <span>Create Trial Showroom</span>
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

        {/* Active Showrooms List */}
        <div className="space-y-3">
          <h2 className="font-display font-bold text-lg text-slate-900">
            All Showrooms ({showrooms.length})
          </h2>

          <div className="grid grid-cols-1 gap-4">
            {showrooms.map((sr) => {
              const isPaid = sr.subscription_status === 'active';
              const isPaused = sr.subscription_status === 'paused';
              const activeEndIso = isPaid ? sr.plan_ends_at : sr.trial_ends_at;
              const daysLeft = activeEndIso
                ? Math.max(
                    0,
                    Math.ceil(
                      (new Date(activeEndIso).getTime() - Date.now()) / (24 * 60 * 60 * 1000)
                    )
                  )
                : null;

              return (
                <div
                  key={sr.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                        {sr.short_code}
                      </span>
                      <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
                        {sr.name}
                      </h3>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          isPaused
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : isPaid
                            ? daysLeft !== null && daysLeft <= 3
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isPaused
                          ? 'Paused'
                          : isPaid
                          ? `Paid • ${sr.plan_name}${daysLeft !== null ? ` (${daysLeft}d left)` : ''}`
                          : `Trial • ${daysLeft ?? 14}d remaining`}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>Owner: <strong className="text-slate-700">{sr.owner_name}</strong></span>
                      <span>•</span>
                      <span className="font-mono">+91 {sr.phone}</span>
                      <span>•</span>
                      <span className="font-mono text-indigo-700 font-semibold">/s/{sr.slug}</span>
                    </div>
                  </div>

                  {/* Quick Actions: Trial -> Paid / Copy Link */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(sr.slug, sr.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      {copiedId === sr.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied Link!</span>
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

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'trial_7d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <Clock className="w-3 h-3" />
                      <span>7d Trial</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'trial_14d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <Clock className="w-3 h-3" />
                      <span>14d Trial</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'activate_30d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <span>1M (30d)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'activate_90d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <span>3M (90d)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'activate_180d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <span>6M (180d)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(sr.id, 'activate_365d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>1Y (365d)</span>
                    </button>

                    {sr.slug !== 'alishan' && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStatusChange(sr.id, 'pause')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
