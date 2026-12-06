import React from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import { AlertTriangle, MessageSquare } from 'lucide-react';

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
  if (!showroom || daysRemaining === undefined || daysRemaining <= 0 || daysRemaining > 3) {
    return null;
  }

  const isTrial = showroom.subscription_status === 'trial';
  const planLabel = isTrial ? 'free trial' : 'subscription plan';
  const endDateIso = isTrial ? showroom.trial_ends_at : showroom.plan_ends_at;
  const endDateStr = endDateIso
    ? new Date(endDateIso).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';

  const supportPhone = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '7676482481')
    .replace(/\D/g, '')
    .slice(-10);

  const renewMsg = encodeURIComponent(
    `Hello! My ShowroomOS ${planLabel} for "${showroom.name}" (/s/${showroom.slug}) expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}. I want to renew now.`
  );

  const dayText =
    daysRemaining === 1
      ? 'expires in less than 24 hours'
      : `expires in ${daysRemaining} days`;

  return (
    <div
      className={`w-full rounded-2xl border ${
        daysRemaining === 1
          ? 'bg-rose-50 border-rose-300 text-rose-950'
          : 'bg-amber-50 border-amber-300 text-amber-950'
      } ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3 sm:px-5 sm:py-3.5'} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs`}
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        <AlertTriangle
          className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 sm:mt-0 ${
            daysRemaining === 1 ? 'text-rose-600' : 'text-amber-600'
          }`}
        />
        <p className="text-xs sm:text-sm font-semibold leading-snug">
          Your {planLabel} for <strong>{showroom.name}</strong> {dayText}
          {endDateStr ? ` (${endDateStr})` : ''}. Renew now to avoid workspace lock.
        </p>
      </div>

      <a
        href={`https://wa.me/91${supportPhone}?text=${renewMsg}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition shadow-2xs ${
          daysRemaining === 1
            ? 'bg-rose-600 hover:bg-rose-700 text-white'
            : 'bg-amber-600 hover:bg-amber-700 text-white'
        }`}
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>Renew Now</span>
      </a>
    </div>
  );
}
