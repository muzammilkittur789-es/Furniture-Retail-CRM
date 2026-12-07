'use client';

import React, { useState, useEffect, useTransition } from 'react';
import Link from 'next/link';
import { formatINR, extractValidIndianPhone, isWalkInSaleRecord } from '@/lib/utils';
import { updateQuoteStatus, assignQuoteToStaffAction, deleteQuoteRecordAction } from '@/app/(admin)/admin/actions';
import type { StaffMember, QuoteStatus, DiscountType, ShowroomConfig } from '@/lib/types/database';
import { QuotePdfModal } from './quote-pdf-modal';
import { encryptZkString } from '@/lib/security/zk-crypto';
import {
  Phone,
  FileText,
  ExternalLink,
  ArrowUpRight,
  Check,
  Calendar,
  User,
  CheckCircle2,
  Eye,
  Trash2,
} from 'lucide-react';

export interface PendingQuoteRow {
  id: string;
  created_at: string;
  updated_at?: string;
  customer_name?: string;
  customer_whatsapp: string;
  subtotal: number;
  final_price: number;
  status: QuoteStatus;
  staffName: string;
  itemsSummary: string;
  itemsCount: number;
  orderNotes?: string;
  advanceDeposit?: number;
  discount_type?: DiscountType;
  discount_value?: number;
  items?: any[];
}

interface PendingQuotesTableProps {
  initialQuotes: PendingQuoteRow[];
  staffList?: StaffMember[];
  showroom?: ShowroomConfig;
  vaultKey?: string | null;
}

const DEFAULT_STAFF_OPTIONS: StaffMember[] = [];

export function PendingQuotesTable({
  initialQuotes,
  staffList = [],
  showroom,
  vaultKey = null,
}: PendingQuotesTableProps) {
  const [quotes, setQuotes] = useState<PendingQuoteRow[]>(initialQuotes);
  const [statusFilter, setStatusFilter] = useState<'all' | QuoteStatus>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedPdfQuote, setSelectedPdfQuote] = useState<PendingQuoteRow | null>(null);
  const [assignToast, setAssignToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setQuotes(initialQuotes);
  }, [initialQuotes]);

  const staffOptions = staffList.length > 0 ? staffList : DEFAULT_STAFF_OPTIONS;

  const pendingCount = quotes.filter((q) => q.status === 'pending').length;
  const contactedCount = quotes.filter((q) => q.status === 'contacted').length;
  const closedCount = quotes.filter((q) => q.status === 'closed').length;
  const noDealCount = quotes.filter((q) => q.status === 'no_deal').length;

  // Keep currently updating quote visible in the active tab so card doesn't abruptly vanish
  const displayedQuotes =
    statusFilter === 'all'
      ? quotes
      : quotes.filter((q) => q.status === statusFilter || q.id === updatingId);

  // 1. Change Quote Status
  const handleStatusChange = (quoteId: string, newStatus: QuoteStatus) => {
    setUpdatingId(quoteId);

    // Optimistic update in place
    setQuotes((prev) =>
      prev.map((q) => (q.id === quoteId ? { ...q, status: newStatus, updated_at: new Date().toISOString() } : q))
    );

    startTransition(async () => {
      const res = await updateQuoteStatus(quoteId, newStatus);
      if (!res.success) {
        alert(res.error || 'Failed to update quote status');
      }
      setUpdatingId(null);
    });
  };

  // 2. Assign Salesperson for Customer Follow-Up
  const handleAssignStaff = (quote: PendingQuoteRow, selectedStaffName: string) => {
    const selectedStaff = staffOptions.find((s) => s.name === selectedStaffName);
    if (!selectedStaff) return;

    setUpdatingId(quote.id);

    // Optimistically update
    setQuotes((prev) =>
      prev.map((q) => (q.id === quote.id ? { ...q, staffName: selectedStaff.name } : q))
    );

    startTransition(async () => {
      const wireWhatsapp = vaultKey
        ? await encryptZkString(quote.customer_whatsapp, vaultKey)
        : quote.customer_whatsapp;
      const wireName =
        vaultKey && quote.customer_name
          ? await encryptZkString(quote.customer_name, vaultKey)
          : quote.customer_name;
      const wireNotes =
        vaultKey && quote.orderNotes
          ? await encryptZkString(quote.orderNotes, vaultKey)
          : quote.orderNotes;

      const res = await assignQuoteToStaffAction(
        quote.id,
        selectedStaff.id,
        selectedStaff.name,
        wireWhatsapp,
        quote.itemsSummary,
        quote.final_price,
        wireName,
        wireNotes,
        quote.advanceDeposit
      );

      if (res.success) {
        setAssignToast(
          `Customer +91 ${quote.customer_whatsapp} assigned to ${selectedStaff.name}!`
        );
        setTimeout(() => setAssignToast(null), 3000);
      } else {
        alert(res.error || 'Failed to assign salesperson');
      }
      setUpdatingId(null);
    });
  };

  if (quotes.length === 0) {
    return (
      <div className="bg-white border border-slate-100 rounded-3xl p-10 sm:p-16 text-center shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4 border border-emerald-200">
          <Check className="w-7 h-7 stroke-[2]" />
        </div>
        <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
          No Pending Quotes
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-sm mx-auto font-normal">
          All customer quotes are currently followed up or closed. New quotes will appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Assignment Feedback Toast */}
      {assignToast && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{assignToast}</span>
        </div>
      )}

      {/* 1-Tap Status Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {[
          { id: 'all', label: 'All Quotes', count: quotes.length },
          { id: 'pending', label: '⏳ Pending', count: pendingCount },
          { id: 'contacted', label: '📞 Called', count: contactedCount },
          { id: 'closed', label: '✅ Sold', count: closedCount },
          { id: 'no_deal', label: '❌ No deal', count: noDealCount },
        ].map((tab) => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-150 active:scale-95 cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                  isActive ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {displayedQuotes.length === 0 ? (
        <div className="bg-white border border-slate-100 rounded-3xl p-8 text-center">
          <p className="text-xs font-medium text-slate-500">
            No quotes match this status in the selected timeframe.
          </p>
        </div>
      ) : (
        <>
          {/* 1. Mobile Cards Layout (Under md: screen) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 md:hidden">
            {displayedQuotes.map((q) => {
          const formattedDate = new Date(q.created_at).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
          const isThisUpdating = updatingId === q.id && isPending;
          const validPhone = extractValidIndianPhone(q.customer_whatsapp);
          const isWalkIn = isWalkInSaleRecord(q);

          return (
            <div
              key={q.id}
              className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-sm space-y-3 overflow-hidden"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      👤 {q.customer_name || 'Walk-in Customer'}
                    </span>
                    {isWalkIn && (
                      <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase tracking-wide shrink-0">
                        Walk-In Sale
                      </span>
                    )}
                  </div>
                  <span className="text-lg font-display font-extrabold text-slate-900 block leading-tight">
                    {formatINR(q.final_price)}
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 font-medium">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>{formattedDate}</span>
                  </div>
                </div>

                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                  {q.itemsCount} {q.itemsCount === 1 ? 'item' : 'items'}
                </span>
              </div>

              {/* Full Touchable Quote Button (Opens PDF Quote directly inside dashboard) */}
              <button
                type="button"
                onClick={() => setSelectedPdfQuote(q)}
                className="block w-full text-left bg-slate-50/90 hover:bg-indigo-50/80 active:scale-[0.98] p-3 rounded-xl border border-slate-200/90 hover:border-indigo-300 transition group shadow-2xs cursor-pointer select-none"
                title="Tap anywhere to view official PDF quote"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0 group-hover:scale-110 transition" />
                    <span className="text-xs text-slate-800 font-bold truncate group-hover:text-indigo-700">
                      {q.itemsSummary}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 bg-indigo-100/80 group-hover:bg-indigo-600 group-hover:text-white px-2.5 py-1 rounded-lg transition shrink-0 shadow-2xs">
                    <Eye className="w-3 h-3" />
                    <span>View PDF Quote</span>
                  </span>
                </div>
                {q.orderNotes && (
                  <div className="mt-1.5 text-[10px] text-indigo-700 font-medium italic bg-indigo-50/80 px-2 py-0.5 rounded-md border border-indigo-200/50 truncate">
                    Customization: &ldquo;{q.orderNotes}&rdquo;
                  </div>
                )}
              </button>

              {/* Assign Follow-Up Salesperson Dropdown on Mobile */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500 font-semibold flex items-center gap-1 shrink-0">
                  <User className="w-3.5 h-3.5 text-indigo-600" />
                  Assign:
                </span>
                <select
                  disabled={isThisUpdating}
                  value={q.staffName}
                  onChange={(e) => handleAssignStaff(q, e.target.value)}
                  className="px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer max-w-[65%] truncate"
                  title="Assign which salesperson follows up"
                >
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Buttons: Direct Call to Customer (when valid phone) & Status Selector */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                {validPhone ? (
                  <a
                    href={`tel:+91${validPhone}`}
                    className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 active:scale-95 px-2.5 py-1.5 rounded-xl border border-indigo-200 transition shadow-2xs min-w-0 max-w-full truncate"
                    title={`Call +91 ${validPhone}`}
                  >
                    <Phone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span className="truncate">+91 {validPhone}</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-xl border border-emerald-200 shrink-0">
                    Walk-In Sale
                  </span>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    disabled={isThisUpdating}
                    value={q.status}
                    onChange={(e) => handleStatusChange(q.id, e.target.value as QuoteStatus)}
                    className={`text-xs font-semibold rounded-xl px-2.5 py-1.5 focus:outline-none cursor-pointer border shadow-2xs shrink-0 max-w-full ${
                      q.status === 'pending'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : q.status === 'contacted'
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : q.status === 'closed'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    <option value="pending">⏳ Pending</option>
                    <option value="contacted">📞 Called</option>
                    <option value="closed">✅ Sold</option>
                    <option value="no_deal">❌ No deal</option>
                  </select>

                  <button
                    type="button"
                    disabled={isThisUpdating}
                    onClick={() => {
                      if (!confirm(`Permanently erase customer record for "${q.customer_name || 'Customer'}"? (DPDP Data Erasure)`)) return;
                      setUpdatingId(q.id);
                      startTransition(async () => {
                        const res = await deleteQuoteRecordAction(q.id);
                        setUpdatingId(null);
                        if (res.success) {
                          setQuotes((prev) => prev.filter((item) => item.id !== q.id));
                          setAssignToast('✓ Customer record erased');
                          setTimeout(() => setAssignToast(null), 3000);
                        } else {
                          alert(res.error || 'Failed to erase record.');
                        }
                      });
                    }}
                    className="p-1.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition"
                    title="Erase customer quote & contact (DPDP Right to Erasure)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Desktop Table Layout (md: and up) */}
      <div className="hidden md:block bg-white border border-slate-100 rounded-3xl shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-900 table-auto">
            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] lg:text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-3 lg:px-4">Date &amp; Time</th>
                <th className="py-3.5 px-3 lg:px-4">Customer Details</th>
                <th className="py-3.5 px-3 lg:px-4">Items</th>
                <th className="py-3.5 px-3 lg:px-4 text-right">Quote Price</th>
                <th className="py-3.5 px-3 lg:px-4 text-center">Assigned Salesperson</th>
                <th className="py-3.5 px-3 lg:px-4 text-center pr-4 lg:pr-6">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedQuotes.map((q) => {
                const formattedDate = new Date(q.created_at).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                const isThisUpdating = updatingId === q.id && isPending;
                const validPhone = extractValidIndianPhone(q.customer_whatsapp);
                const isWalkIn = isWalkInSaleRecord(q);

                return (
                  <tr key={q.id} className="hover:bg-slate-50/70 transition-colors group">
                    <td className="py-3 px-3 lg:px-4 text-xs text-slate-500 whitespace-nowrap font-medium">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{formattedDate}</span>
                      </div>
                    </td>

                    <td className="py-3 px-3 lg:px-4 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-slate-900 leading-tight">
                            {q.customer_name || 'Walk-in Customer'}
                          </span>
                          {isWalkIn && (
                            <span className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase tracking-wide">
                              Walk-In Sale
                            </span>
                          )}
                        </div>
                        {validPhone ? (
                          <a
                            href={`tel:+91${validPhone}`}
                            className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-lg border border-indigo-200/80 transition shadow-2xs"
                            title={`Call customer directly at +91 ${validPhone}`}
                          >
                            <Phone className="w-3 h-3 text-indigo-600 shrink-0" />
                            <span>+91 {validPhone}</span>
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Direct Showroom Counter
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 lg:px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedPdfQuote(q)}
                        className="group flex flex-col gap-1 w-full text-left max-w-[200px] lg:max-w-[260px] p-2 rounded-xl bg-slate-50/70 hover:bg-indigo-50/80 border border-slate-100 hover:border-indigo-200 transition cursor-pointer"
                        title="Click to view official PDF quote in dashboard"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0 group-hover:scale-105 transition" />
                            <span className="truncate text-xs text-slate-800 font-bold group-hover:text-indigo-700" title={q.itemsSummary}>
                              {q.itemsSummary}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-100/70 group-hover:bg-indigo-600 group-hover:text-white px-1.5 py-0.5 rounded border border-indigo-200/60 transition shrink-0">
                            PDF Quote
                          </span>
                        </div>
                        {q.orderNotes && (
                          <span className="text-[10px] text-indigo-700 font-medium italic bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200/50 truncate block">
                            Customization: &ldquo;{q.orderNotes}&rdquo;
                          </span>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-3 lg:px-4 text-right font-display text-sm lg:text-base font-extrabold text-slate-900 whitespace-nowrap">
                      {formatINR(Number(q.final_price))}
                    </td>

                    {/* Assigned Salesperson Dropdown (Easy 1-Tap UI for Owner) */}
                    <td className="py-3 px-3 lg:px-4 text-center whitespace-nowrap">
                      <select
                        disabled={isThisUpdating}
                        value={q.staffName}
                        onChange={(e) => handleAssignStaff(q, e.target.value)}
                        className="px-2.5 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs transition max-w-[150px] truncate"
                        title="Change which salesperson follows up with this customer"
                      >
                        {staffOptions.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3 px-3 lg:px-4 text-center whitespace-nowrap pr-4 lg:pr-6">
                      <div className="inline-flex items-center gap-1.5">
                        <select
                          disabled={isThisUpdating}
                          value={q.status}
                          onChange={(e) => handleStatusChange(q.id, e.target.value as QuoteStatus)}
                          className={`text-xs font-semibold rounded-xl px-2.5 py-1 focus:outline-none cursor-pointer border shadow-2xs transition ${
                            q.status === 'pending'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : q.status === 'contacted'
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : q.status === 'closed'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          <option value="pending">⏳ Pending</option>
                          <option value="contacted">📞 Called</option>
                          <option value="closed">✅ Sold</option>
                          <option value="no_deal">❌ No deal</option>
                        </select>
                        <button
                          type="button"
                          disabled={isThisUpdating}
                          onClick={() => {
                            if (!confirm(`Permanently erase customer record for "${q.customer_name || 'Customer'}"? (DPDP Data Erasure)`)) return;
                            setUpdatingId(q.id);
                            startTransition(async () => {
                              const res = await deleteQuoteRecordAction(q.id);
                              setUpdatingId(null);
                              if (res.success) {
                                setQuotes((prev) => prev.filter((item) => item.id !== q.id));
                                setAssignToast('✓ Customer record erased');
                                setTimeout(() => setAssignToast(null), 3000);
                              } else {
                                alert(res.error || 'Failed to erase record.');
                              }
                            });
                          }}
                          className="p-1.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition"
                          title="Erase customer quote & contact (DPDP Right to Erasure)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Interactive Official Quotation PDF Modal */}
      <QuotePdfModal
        quote={selectedPdfQuote}
        showroom={showroom}
        onClose={() => setSelectedPdfQuote(null)}
      />
    </div>
  );
}
