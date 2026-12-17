'use client';

import React, { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ShowroomConfig } from '@/lib/types/database';
import { getShowroomDaysRemaining } from '@/lib/subscription/dates';

export type PlanBadgeTone = 'green' | 'yellow' | 'red';

/**
 * Resolves exact color tone for the Admin plan & days-left badge:
 * - Red when 1 day left (<= 1)
 * - Yellow when 3 days left (2 or 3 days left)
 * - Green for all other active/trial durations (> 3 days or unlimited)
 */
export function getPlanBadgeTone(daysRemaining?: number): PlanBadgeTone {
  if (daysRemaining !== undefined) {
    if (daysRemaining <= 1) return 'red';
    if (daysRemaining <= 3) return 'yellow';
  }
  return 'green';
}

interface PlanStatusBadgeProps {
  showroom?: ShowroomConfig;
  daysRemaining?: number;
  variant?: 'light' | 'dark';
  className?: string;
}

export function PlanStatusBadge({
  showroom,
  daysRemaining,
  variant = 'light',
  className = '',
}: PlanStatusBadgeProps) {
  const [liveNowMs, setLiveNowMs] = useState<number | null>(null);

  useEffect(() => {
    const syncNow = () => setLiveNowMs(Date.now());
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

  if (!showroom) return null;

  const effectiveDaysRemaining =
    liveNowMs !== null ? getShowroomDaysRemaining(showroom, liveNowMs) : daysRemaining;

  const tone = getPlanBadgeTone(effectiveDaysRemaining);
  const planName =
    showroom.plan_name?.trim() ||
    (showroom.subscription_status === 'trial' ? 'Free Trial' : 'Active Plan');

  const daysText =
    effectiveDaysRemaining === undefined
      ? 'Unlimited'
      : effectiveDaysRemaining <= 0
      ? 'Expires today'
      : effectiveDaysRemaining === 1
      ? '1 day left'
      : `${effectiveDaysRemaining} days left`;

  const showRenewButton = effectiveDaysRemaining !== undefined && effectiveDaysRemaining <= 3;

  const supportPhone = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '7676482481')
    .replace(/\D/g, '')
    .slice(-10);
  const isTrial = showroom.subscription_status === 'trial';
  const renewTimingText =
    effectiveDaysRemaining !== undefined && effectiveDaysRemaining <= 0
      ? 'expires today'
      : `expires in ${effectiveDaysRemaining} day${effectiveDaysRemaining === 1 ? '' : 's'}`;
  const renewMsg = encodeURIComponent(
    `Hello! My Furniture OS ${isTrial ? 'trial' : 'subscription plan'} (${planName}) for "${showroom.name}" (/s/${showroom.slug}) ${renewTimingText}. I would like to renew now.`
  );
  const renewUrl = `https://wa.me/91${supportPhone}?text=${renewMsg}`;

  const toneStyles: Record<'light' | 'dark', Record<PlanBadgeTone, string>> = {
    light: {
      green: 'bg-emerald-50/90 text-emerald-800 border-emerald-200/90',
      yellow: 'bg-amber-50/95 text-amber-900 border-amber-300',
      red: 'bg-rose-50/95 text-rose-800 border-rose-300',
    },
    dark: {
      green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      yellow: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      red: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    },
  };

  const dotStyles: Record<PlanBadgeTone, string> = {
    green: 'bg-emerald-500',
    yellow: 'bg-amber-500',
    red: 'bg-rose-500 animate-pulse',
  };

  const renewBtnStyles: Record<'light' | 'dark', Record<PlanBadgeTone, string>> = {
    light: {
      green: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      yellow: 'bg-slate-900 hover:bg-slate-800 text-white',
      red: 'bg-rose-600 hover:bg-rose-700 text-white',
    },
    dark: {
      green: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
      yellow: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
      red: 'bg-rose-500 hover:bg-rose-400 text-white',
    },
  };

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-semibold shadow-2xs ${toneStyles[variant][tone]} ${className}`}
      title={`${planName} — ${daysText}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotStyles[tone]}`} />
      <span className="truncate max-w-[170px] sm:max-w-none">{planName}</span>
      <span className="opacity-35">|</span>
      <span className="whitespace-nowrap font-bold tabular-nums">{daysText}</span>

      {showRenewButton && (
        <a
          href={renewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition shadow-2xs ml-0.5 ${renewBtnStyles[variant][tone]}`}
        >
          <span>Renew</span>
          <ArrowUpRight className="w-3 h-3 opacity-85" />
        </a>
      )}
    </div>
  );
}
