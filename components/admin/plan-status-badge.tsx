import React from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';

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
  if (!showroom) return null;

  const tone = getPlanBadgeTone(daysRemaining);
  const planName =
    showroom.plan_name?.trim() ||
    (showroom.subscription_status === 'trial' ? 'Free Trial' : 'Active Plan');

  const daysText =
    daysRemaining === undefined
      ? 'Unlimited'
      : daysRemaining === 1
      ? '1 day left'
      : `${daysRemaining} days left`;

  const toneStyles: Record<'light' | 'dark', Record<PlanBadgeTone, string>> = {
    light: {
      green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      yellow: 'bg-amber-50 text-amber-900 border-amber-300',
      red: 'bg-rose-50 text-rose-800 border-rose-300',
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

  const Icon =
    tone === 'red' ? AlertCircle : tone === 'yellow' ? Clock : CheckCircle2;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-bold shadow-2xs ${toneStyles[variant][tone]} ${className}`}
      title={`${planName} — ${daysText}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotStyles[tone]}`} />
      <Icon className="w-3.5 h-3.5 shrink-0 opacity-90" />
      <span className="truncate max-w-[170px] sm:max-w-none">{planName}</span>
      <span className="opacity-45">•</span>
      <span className="whitespace-nowrap font-extrabold">{daysText}</span>
    </div>
  );
}
