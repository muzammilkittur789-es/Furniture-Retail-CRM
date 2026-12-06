'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { formatINR } from '@/lib/utils';
import type { ShowroomConfig } from '@/lib/types/database';
import type { FullQuoteRecord } from './admin-dashboard-client';
import { MessageSquare, Copy, Check, Send, X, Moon, Clock, Phone } from 'lucide-react';

interface Daily10pmReportModalProps {
  quotes: FullQuoteRecord[];
  showroom?: ShowroomConfig;
  totalPendingAmount: number;
  totalPendingCount: number;
  todayClosedAmount?: number;
  ownerWhatsapp?: string;
}

export function Daily10pmReportModal({
  quotes,
  showroom,
  totalPendingAmount,
  totalPendingCount,
  todayClosedAmount = 0,
  ownerWhatsapp,
}: Daily10pmReportModalProps) {
  const showroomName = showroom?.name || 'Alishan Furnitures';
  const defaultPhone = (
    ownerWhatsapp ||
    showroom?.whatsapp_number ||
    showroom?.phone ||
    '7676482481'
  )
    .replace(/\D/g, '')
    .slice(-10);
  const storageKey = `showroom_owner_whatsapp_${showroom?.slug || 'alishan'}`;

  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ownerNumber, setOwnerNumber] = useState<string>(defaultPhone);

  useEffect(() => {
    setOwnerNumber(defaultPhone);
  }, [defaultPhone]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(storageKey);
      if (saved) setOwnerNumber(saved);
    }
  }, [storageKey]);

  const handleNumberChange = (num: string) => {
    const clean = num.replace(/\D/g, '').slice(0, 10);
    setOwnerNumber(clean);
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, clean);
    }
  };

  const todayStr = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const { todayQuotesCount, staffLines, topPendingLines } = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const todays = quotes.filter((q) => {
      const cTime = new Date(q.created_at).getTime();
      const uTime = q.updated_at ? new Date(q.updated_at).getTime() : 0;
      return Math.max(cTime, uTime) >= startOfToday;
    });

    const staffMap = new Map<string, { count: number; total: number }>();
    for (const q of todays) {
      const name = q.staffName || 'Showroom Staff';
      const entry = staffMap.get(name) || { count: 0, total: 0 };
      entry.count += 1;
      entry.total += Number(q.final_price || 0);
      staffMap.set(name, entry);
    }

    const sLines = Array.from(staffMap.entries()).map(
      ([name, s], idx) => `${idx + 1}. ${name}: ${s.count} quote${s.count === 1 ? '' : 's'} (${formatINR(s.total)})`
    );

    const pendingTargets = quotes
      .filter((q) => q.status === 'pending' || q.status === 'contacted')
      .sort((a, b) => Number(b.final_price || 0) - Number(a.final_price || 0))
      .slice(0, 3)
      .map((q) => {
        const contact = q.customer_whatsapp ? `+91 ${q.customer_whatsapp}` : 'Walk-In';
        const label = q.customer_name ? `${q.customer_name} (${contact})` : contact;
        return `• ${label}: ${formatINR(q.final_price)} (${q.itemsSummary})`;
      });

    return {
      todayQuotesCount: todays.length,
      staffLines: sLines.length > 0 ? sLines : ['• No quotes logged today'],
      topPendingLines:
        pendingTargets.length > 0 ? pendingTargets : ['• No pending customer follow-ups right now'],
    };
  }, [quotes]);

  const dashboardOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://alishan-furnitures01.vercel.app';

  const rawReportMessage = `*${showroomName} - Daily Closing Report*
📅 Date: ${todayStr} | 10:00 PM

*TODAY'S SUMMARY:*
• Quotes Active Today: ${todayQuotesCount}
• Pending Follow-ups (${totalPendingCount}): ${formatINR(totalPendingAmount)}
• Deals Sold / Closed Today: ${formatINR(todayClosedAmount)}

*STAFF ACTIVITY TODAY:*
${staffLines.join('\n')}

*TOP CUSTOMERS TO CALL TOMORROW:*
${topPendingLines.join('\n')}

*View Full Showroom Dashboard:*
${dashboardOrigin}/admin`;

  const handleCopy = () => {
    navigator.clipboard.writeText(rawReportMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendToOwner = () => {
    const targetNumber = ownerNumber.length === 10 ? ownerNumber : defaultPhone;
    const encoded = encodeURIComponent(rawReportMessage);
    window.open(`https://wa.me/91${targetNumber}?text=${encoded}`, '_blank');
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 text-emerald-700 hover:text-emerald-800 text-xs font-bold transition shadow-2xs active:scale-95 shrink-0"
        title="Preview or Send 10 PM Closing WhatsApp Report"
      >
        <Moon className="w-3.5 h-3.5 text-emerald-600" />
        <span>10 PM Report</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center font-bold shadow-xs">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    Daily 10:00 PM Owner Report
                  </h3>
                  <span className="text-xs text-slate-500">
                    Live closing summary for {showroomName}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 bg-[#EFEAE2] flex flex-col items-center max-h-[55vh] overflow-y-auto">
              <div className="relative w-full max-w-md bg-white rounded-2xl rounded-tl-xs p-4 shadow-sm border border-slate-200/80 text-xs sm:text-sm text-slate-900 leading-relaxed font-sans">
                <div className="font-bold text-emerald-800 border-b border-slate-100 pb-2 mb-2 flex items-center justify-between gap-2">
                  <span className="truncate">{showroomName} - Daily Closing Report</span>
                  <span className="text-[10px] font-normal text-slate-400 flex items-center gap-1 shrink-0">
                    <Clock className="w-3 h-3" />
                    10:00 PM
                  </span>
                </div>

                <div className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {rawReportMessage}
                </div>

                <div className="mt-2 text-right">
                  <span className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                    22:00 PM
                    <span className="text-sky-500 font-bold">✓✓</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="p-5 bg-white border-t border-slate-100 space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Owner WhatsApp Number</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-mono font-bold">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={ownerNumber}
                    onChange={(e) => handleNumberChange(e.target.value)}
                    placeholder="10-digit WhatsApp"
                    className="w-full pl-11 pr-4 py-2 rounded-xl border border-slate-300 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-700">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Report</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSendToOwner}
                  className="flex-[1.5] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-md shadow-emerald-600/20"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send on WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
