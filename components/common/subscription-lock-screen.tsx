import React from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import { ArrowRight, Lock, MessageCircle, ShieldAlert } from 'lucide-react';

interface SubscriptionLockScreenProps {
  showroom: ShowroomConfig;
  reason?: 'trial_expired' | 'plan_expired' | 'paused';
}

export function SubscriptionLockScreen({ showroom, reason }: SubscriptionLockScreenProps) {
  const title =
    reason === 'trial_expired'
      ? 'Free Trial Completed'
      : reason === 'plan_expired'
      ? 'Subscription Renewal Due'
      : 'Workspace Temporarily Paused';

  const description =
    reason === 'trial_expired'
      ? `Your free trial for ${showroom.name} has concluded. Your catalog, quotes, and customer data are safely preserved — activate your monthly plan to resume instantly.`
      : reason === 'plan_expired'
      ? `The active subscription period for ${showroom.name} has ended. Renew your plan to unlock your Sales Floor and Admin Dashboard.`
      : `Access to ${showroom.name} is temporarily paused by platform administration. Please contact support to reactivate.`;

  const ctaLabel =
    reason === 'trial_expired'
      ? 'Activate via WhatsApp'
      : reason === 'plan_expired'
      ? 'Renew via WhatsApp'
      : 'Contact Support on WhatsApp';

  const whatsappMsg = encodeURIComponent(
    `Hello! I would like to activate/renew the Furniture OS subscription for "${showroom.name}" (Code: ${showroom.slug}).`
  );

  const supportWhatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '7676482481')
    .replace(/\D/g, '')
    .slice(-10);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5 sm:p-6">
      <div className="max-w-md w-full bg-slate-900/95 border border-slate-800/90 rounded-3xl p-7 sm:p-8 text-center space-y-6 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
          {reason === 'paused' ? <ShieldAlert className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-mono uppercase tracking-widest text-amber-400 font-bold">
            {showroom.name}
          </span>
          <h1 className="text-2xl font-display font-extrabold text-white">{title}</h1>
          <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
        </div>

        <a
          href={`https://wa.me/91${supportWhatsapp}?text=${whatsappMsg}`}
          target="_blank"
          rel="noopener noreferrer"
          className="group w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-semibold text-sm tracking-tight whitespace-nowrap border border-emerald-300/40 shadow-[0_8px_24px_-6px_rgba(16,185,129,0.45)] hover:shadow-[0_10px_28px_-4px_rgba(16,185,129,0.55)] transition-all duration-200 active:scale-[0.99]"
        >
          <MessageCircle className="w-4 h-4 shrink-0 stroke-[2.2]" />
          <span>{ctaLabel}</span>
          <ArrowRight className="w-4 h-4 shrink-0 opacity-75 group-hover:translate-x-0.5 transition-transform" />
        </a>

        <p className="text-[11px] text-slate-500 font-mono">
          Workspace Code: {showroom.slug}
        </p>
      </div>
    </div>
  );
}
