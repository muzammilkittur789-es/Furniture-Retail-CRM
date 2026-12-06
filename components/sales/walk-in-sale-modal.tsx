'use client';

import React, { useState, useMemo } from 'react';
import { Product, DiscountType } from '@/lib/types/database';
import {
  formatINR,
  computeShowroomFinancials,
  extractValidIndianPhone,
} from '@/lib/utils';
import {
  ShoppingBag,
  Sparkles,
  Phone,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';

export interface WalkInSaleSubmitPayload {
  customerName: string;
  customerPhone: string;
  discountType: DiscountType;
  discountValue: number;
  orderNotes?: string;
  advanceDeposit?: number;
}

interface WalkInSaleModalProps {
  product: Product | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (data: WalkInSaleSubmitPayload) => void;
}

export function WalkInSaleModal({
  product,
  isSubmitting,
  onClose,
  onConfirm,
}: WalkInSaleModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percentage');
  const [discountValueInput, setDiscountValueInput] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [advanceDepositInput, setAdvanceDepositInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const subtotal = product ? Number(product.price) : 0;
  const numericalDiscount = parseFloat(discountValueInput) || 0;
  const numericalAdvance = parseFloat(advanceDepositInput) || 0;

  const math = useMemo(
    () =>
      computeShowroomFinancials(
        subtotal,
        discountType,
        numericalDiscount,
        numericalAdvance
      ),
    [subtotal, discountType, numericalDiscount, numericalAdvance]
  );

  if (!product) return null;

  const validPhone = extractValidIndianPhone(whatsappNumber);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = customerName.trim().slice(0, 80);
    if (!trimmedName) {
      setFormError("Please enter the customer's full name.");
      return;
    }

    if (!validPhone) {
      setFormError(
        'Please enter a valid 10-digit Indian WhatsApp/mobile number starting with 6, 7, 8, or 9.'
      );
      return;
    }

    onConfirm({
      customerName: trimmedName,
      customerPhone: validPhone,
      discountType,
      discountValue: numericalDiscount,
      orderNotes: orderNotes.trim() || undefined,
      advanceDeposit: math.advanceDeposit > 0 ? math.advanceDeposit : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 bg-emerald-50/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/20">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Walk-In Sale • -1 Stock
              </span>
              <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 truncate">
                {product.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition shrink-0"
            title="Cancel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Matching Quote Cart */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 min-h-0">
            {/* Stock Deduction Preview */}
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs flex items-center justify-between">
              <span className="text-slate-500 font-medium">
                Showroom Stock: <strong className="text-slate-900">{product.stock_quantity ?? 1}</strong> →{' '}
                <strong className="text-emerald-700">
                  {Math.max(0, (product.stock_quantity ?? 1) - 1)} left
                </strong>
              </span>
              <span className="font-display font-bold text-slate-900">
                {formatINR(subtotal)}
              </span>
            </div>

            {/* Discount Block */}
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  Discount
                </span>

                <div className="inline-flex rounded-xl bg-slate-200/80 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDiscountType('flat')}
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg transition-all ${
                      discountType === 'flat'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ₹ Flat
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountType('percentage')}
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded-lg transition-all ${
                      discountType === 'percentage'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    % Off
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '0%', val: '0' },
                  { label: '5% Off', val: '5' },
                  { label: '10% Off', val: '10' },
                  { label: '15% Off', val: '15' },
                ].map((chip) => {
                  const active = discountType === 'percentage' && discountValueInput === chip.val;
                  return (
                    <button
                      key={chip.val}
                      type="button"
                      onClick={() => {
                        setDiscountType('percentage');
                        setDiscountValueInput(chip.val);
                      }}
                      className={`py-1.5 px-1 rounded-xl text-xs font-bold transition text-center border active:scale-95 ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max={discountType === 'percentage' ? 100 : subtotal}
                  value={discountValueInput}
                  onChange={(e) => setDiscountValueInput(e.target.value)}
                  placeholder={discountType === 'percentage' ? 'Custom % (e.g. 10)' : 'Custom ₹ (e.g. 15000)'}
                  className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-600">
                  {discountType === 'percentage' ? '%' : '₹'}
                </span>
              </div>

              {math.discountAmount > 0 && (
                <div className="flex items-center justify-between text-xs text-emerald-800 bg-emerald-50 p-1.5 px-2.5 rounded-xl border border-emerald-200 font-semibold">
                  <span className="flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Discount Applied:
                  </span>
                  <span>-{formatINR(math.discountAmount)}</span>
                </div>
              )}
            </div>

            {/* Customer Name (Required) */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <span>Customer Name</span>
                  <span className="text-rose-500 font-bold">*</span>
                </span>
                <span className="text-[10px] text-rose-600 font-bold bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                  Required
                </span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Imran Khan"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600 focus:bg-white transition-all"
              />
            </div>

            {/* Customer WhatsApp / Mobile Number (Required) */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <span>Customer WhatsApp Number</span>
                  <span className="text-rose-500 font-bold">*</span>
                </span>
                <span className="text-[10px] text-rose-600 font-bold bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                  Required
                </span>
              </label>
              <div className="flex items-center rounded-2xl bg-slate-50 border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/25 focus-within:border-emerald-600 focus-within:bg-white transition-all">
                <div className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border-r border-emerald-200 text-xs font-bold text-emerald-800 select-none shrink-0">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>+91</span>
                </div>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 bg-transparent text-sm font-semibold tracking-wider text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Order Notes / Customizations (Optional) */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Order Notes / Customizations</span>
                <span className="text-[10px] text-slate-400 font-medium">Optional</span>
              </label>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="e.g. Deliver Saturday morning, include polish kit"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 focus:bg-white transition-all"
              />
            </div>

            {/* Advance Token Received (Optional) */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>Advance Token / Amount Paid (₹)</span>
                <span className="text-[10px] text-slate-400 font-medium">Optional</span>
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max={math.finalPrice}
                  value={advanceDepositInput}
                  onChange={(e) => setAdvanceDepositInput(e.target.value)}
                  placeholder="e.g. 50000 (leave blank if full payment)"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 focus:bg-white transition-all"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  ₹ INR
                </span>
              </div>
              {math.advanceDeposit > 0 && (
                <div className="flex items-center justify-between text-xs text-amber-900 bg-amber-50 p-2 rounded-xl border border-amber-200 font-semibold mt-1">
                  <span>Balance Due on Delivery:</span>
                  <span className="font-bold">{formatINR(math.balanceDue)}</span>
                </div>
              )}
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}
            <p className="text-[10px] text-slate-500 leading-snug">
              Customer details are used solely to record this purchase &amp; showroom updates (
              <a href="/privacy" target="_blank" className="underline hover:text-slate-700">
                Privacy Policy
              </a>
              ).
            </p>
          </div>

          {/* Sticky Bottom Total + Confirm Button */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/80 shrink-0 space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-700 block">
                  Walk-In Final Total
                </span>
                <span className="text-[10px] text-slate-400">All taxes included</span>
              </div>
              <span className="text-2xl font-display font-extrabold text-slate-950 tracking-tight">
                {formatINR(math.finalPrice)}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="h-10 px-4 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-100 text-slate-600 font-semibold text-xs whitespace-nowrap transition-colors shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !customerName.trim() || !validPhone}
                className="flex-1 h-10 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-semibold text-xs sm:text-sm tracking-wide shadow-sm shadow-emerald-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.5]" />
                <span>{isSubmitting ? 'Recording...' : 'Confirm Sale'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
