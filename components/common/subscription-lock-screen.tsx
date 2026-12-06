import React from 'react';
import { ShowroomConfig } from '@/lib/types/database';
import { Lock, MessageSquare, ShieldAlert } from 'lucide-react';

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

  const whatsappMsg = encodeURIComponent(
    `Hello! I would like to activate/renew the ShowroomOS subscription for "${showroom.name}" (Code: ${showroom.slug}).`
  );

  const supportWhatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '7676482481')
    .replace(/\D/g, '')
    .slice(-10);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
          {reason === 'paused' ? <ShieldAlert className="w-8 h-8" /> : <Lock className="w-8 h-8" />}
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
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition shadow-lg shadow-emerald-600/25"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Activate / Renew via WhatsApp</span>
        </a>

        <p className="text-[11px] text-slate-500 font-mono">
          Workspace Code: {showroom.slug}
        </p>
      </div>
    </div>
  );
}
