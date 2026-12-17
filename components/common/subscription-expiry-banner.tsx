import React from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import { AlertTriangle, ArrowUpRight, Clock } from 'lucide-react';

interface SubscriptionExpiryBannerProps {
  showroom?: ShowroomConfig;
  daysRemaining?: number;
  compact?: boolean;
}

export function SubscriptionExpiryBanner({
  showroom,
  daysRemaining,
  compact = false,
}: SubscriptionExpiryBannerProps) {
  if (!showroom || daysRemaining === undefined || daysRemaining < 0 || daysRemaining > 3) {
    return null;
  }

  const isTrial = showroom.subscription_status === 'trial';
  const labelPrefix = isTrial ? 'Trial' : 'Plan';
  const isUrgent = daysRemaining <= 1;
  const endDateIso = isTrial ? showroom.trial_ends_at : showroom.plan_ends_at;
  const endDateStr = endDateIso
    ? new Date(endDateIso).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Asia/Kolkata',
      })
    : '';

  const supportPhone = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '7676482481')
    .replace(/\D/g, '')
    .slice(-10);

  const timingText =
    daysRemaining === 0
      ? 'expires today'
      : `expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`;

  const renewMsg = encodeURIComponent(
    `Hello! My Furniture OS ${labelPrefix.toLowerCase()} for "${showroom.name}" (/s/${showroom.slug}) ${timingText}. I would like to renew now.`
  );

  const headline =
    daysRemaining === 0
      ? `${labelPrefix} expires today`
      : isUrgent
      ? `${labelPrefix} ends in 1 day`
      : `${labelPrefix} ends in ${daysRemaining} days`;

  return (
    <div
      className={`w-full rounded-xl border ${
        isUrgent
          ? 'bg-rose-50/90 border-rose-200 text-rose-950'
          : 'bg-amber-50/90 border-amber-200 text-amber-950'
      } ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5 sm:px-4'} flex items-center justify-between gap-3 shadow-2xs`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
            isUrgent ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'
          }`}
        >
          {isUrgent ? (
            <AlertTriangle className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
        </span>
        <p className="text-xs font-semibold truncate">
          <span>{headline}</span>
          {endDateStr && (
            <span className="opacity-65 font-medium ml-1.5">• {endDateStr}</span>
          )}
        </p>
      </div>

      <a
        href={`https://wa.me/91${supportPhone}?text=${renewMsg}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition shadow-2xs ${
          isUrgent
            ? 'bg-rose-600 hover:bg-rose-700 text-white'
            : 'bg-slate-900 hover:bg-slate-800 text-white'
        }`}
      >
        <span>Renew</span>
        <ArrowUpRight className="w-3.5 h-3.5 opacity-80" />
      </a>
    </div>
  );
}
