'use client';

import React from 'react';
import { formatINR } from '@/lib/utils';
import { isZkEncrypted } from '@/lib/security/zk-crypto';
import type { ShowroomConfig } from '@/lib/types/database';
import { PrintButton } from './print-button';
import { Sparkles, UserCheck, Clock, MessageCircle, Phone, Truck, ShieldCheck, CheckCircle2 } from 'lucide-react';

const DEFAULT_QUOTE_IMAGE =
  'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';

export interface PopulatedQuoteItem {
  id: string;
  price_at_time: number;
  quantity?: number;
  product: {
    id: string;
    name: string;
    material: string;
    dimensions: string;
    more_info?: string;
    image_url: string;
  };
}

export interface PopulatedQuote {
  id: string;
  customer_name?: string;
  customer_whatsapp: string;
  order_notes?: string;
  advance_deposit?: number;
  subtotal: number;
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  final_price: number;
  status: 'pending' | 'contacted' | 'closed' | 'no_deal';
  created_at: string;
  staff: {
    id: string;
    name: string;
    role: string;
  } | null;
  items: PopulatedQuoteItem[];
}

interface QuoteDocumentProps {
  quote: PopulatedQuote;
  showroom?: ShowroomConfig;
}

export function QuoteDocument({ quote, showroom }: QuoteDocumentProps) {
  const showroomName = showroom?.name || 'Alishan Furnitures';
  const showroomCode = showroom?.short_code || 'AF';
  const showroomPhone = (
    showroom?.whatsapp_number ||
    showroom?.phone ||
    '7676482481'
  )
    .replace(/\D/g, '')
    .slice(-10);
  const formattedDate = new Date(quote.created_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const discountSavings = Math.max(0, quote.subtotal - quote.final_price);

  const discountLabel =
    quote.discount_type === 'percentage' && Number(quote.discount_value) > 0
      ? `Showroom Discount (${quote.discount_value}%)`
      : 'Showroom Discount';

  const shortRef = quote.id.split('-')[0].toUpperCase();

  const createdAtDate = new Date(quote.created_at);
  const validUntilDate = new Date(createdAtDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  const validUntilFormatted = validUntilDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const isClosed = quote.status === 'closed';
  const isNoDeal = quote.status === 'no_deal';

  const itemNames = quote.items.map((i) => i.product.name).join(', ');

  let whatsappBtnLabel = 'Confirm Booking on WhatsApp';
  let whatsappMsg =
    `Hello ${showroomName}! I would like to confirm my booking for Quote #${shortRef}.\n` +
    `Items: ${itemNames}\n` +
    `Final Total: ${formatINR(quote.final_price)}\n\n` +
    `Please share the payment details and delivery schedule.`;

  if (isClosed) {
    whatsappBtnLabel = 'Track Order / Delivery on WhatsApp';
    whatsappMsg = `Hello ${showroomName}! I am following up on my confirmed order for Quote #${shortRef} (${itemNames}). Please share the dispatch schedule and delivery updates.`;
  } else if (isNoDeal) {
    whatsappBtnLabel = 'Contact Showroom on WhatsApp';
    whatsappMsg = `Hello ${showroomName}! Regarding Quote #${shortRef}, I would like to ask a question or explore alternative pieces.`;
  }

  const whatsappConfirmUrl = `https://wa.me/91${showroomPhone}?text=${encodeURIComponent(whatsappMsg)}`;

  return (
    <div className="w-full max-w-2xl mx-auto bg-white border border-slate-200/90 rounded-[2rem] sm:rounded-[2.5rem] shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] overflow-hidden text-slate-900 my-2 sm:my-6 md:my-10 print:border-none print:shadow-none print:my-0 print:p-0 relative">
      {/* Decorative Top Accent Edge */}
      <div
        className={`h-2 w-full no-print ${
          isClosed
            ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600'
            : isNoDeal
            ? 'bg-gradient-to-r from-slate-400 via-slate-500 to-slate-600'
            : 'bg-gradient-to-r from-indigo-600 via-emerald-500 to-amber-500'
        }`}
      />

      {/* Top Header - Unified structure for both mobile and desktop */}
      <header className="p-5 sm:p-8 md:p-12 border-b border-slate-100 flex items-center justify-between gap-3 sm:gap-6">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {showroom?.logo_url ? (
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white border border-slate-200 p-1 flex items-center justify-center overflow-hidden shadow-xs shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={showroom.logo_url}
                alt={`${showroomName} logo`}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white flex items-center justify-center font-display text-base sm:text-xl font-bold shadow-md shadow-indigo-600/25 shrink-0">
              {showroomCode}
            </span>
          )}
          <div className="min-w-0">
            <span className="font-display text-base sm:text-2xl tracking-wide font-extrabold text-slate-900 uppercase block truncate">
              {showroomName}
            </span>
            <span className="text-[9px] sm:text-[10px] uppercase tracking-[0.18em] text-indigo-600 font-bold block">
              Furniture Showroom
            </span>
          </div>
        </div>

        <div className="text-right shrink-0">
          {isClosed ? (
            <span className="inline-block px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full bg-emerald-50 text-emerald-800 text-[10px] sm:text-xs font-bold tracking-wider uppercase mb-1 border border-emerald-300">
              ✅ Order Confirmed
            </span>
          ) : isNoDeal ? (
            <span className="inline-block px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] sm:text-xs font-bold tracking-wider uppercase mb-1 border border-slate-300">
              ❌ Quote Closed
            </span>
          ) : (
            <span className="inline-block px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full bg-indigo-50 text-indigo-700 text-[10px] sm:text-xs font-bold tracking-wider uppercase mb-1 border border-indigo-200">
              Price Quote
            </span>
          )}
          <p className="text-[11px] sm:text-xs font-mono text-slate-600 font-bold">Quote #{shortRef}</p>
          <p className="text-[10px] sm:text-xs text-slate-400 mt-0.5">{formattedDate}</p>
        </div>
      </header>

      {/* Structured 2-Column Client & Quotation Details Panel */}
      <div className="px-5 sm:px-8 md:px-12 py-4 bg-slate-50/90 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-6">
        <div className="space-y-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Prepared For
          </span>
          <p className="text-sm font-display font-bold text-slate-900">
            {quote.customer_name && !isZkEncrypted(quote.customer_name)
              ? quote.customer_name
              : 'Showroom Walk-in Client'}
          </p>
          <p className="text-[11px] text-slate-500">
            {quote.customer_whatsapp &&
            !isZkEncrypted(quote.customer_whatsapp) &&
            quote.customer_whatsapp.replace(/\D/g, '').length >= 10
              ? `WhatsApp: ••••${quote.customer_whatsapp.replace(/\D/g, '').slice(-4)}`
              : 'Walk-in Showroom Consultation'}
          </p>
        </div>

        <div className="sm:text-right flex sm:flex-col justify-between sm:justify-start gap-2 sm:gap-1 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-slate-200/60">
          <div className="flex sm:justify-end items-center gap-1.5 text-xs">
            <UserCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="text-slate-500">Sales Advisor:</span>
            <span className="font-display font-bold text-slate-900">
              {quote.staff?.name || 'Showroom Staff'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            Valid Until:{' '}
            <span className="font-mono font-bold text-indigo-700">{validUntilFormatted}</span>
          </div>
        </div>
      </div>

      {/* Body: Structured Item Schedule */}
      <section className="p-5 sm:p-8 md:p-12">
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-100/90 border border-slate-200/90 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
          <span>Selected Items ({quote.items.length}) &amp; Specifications</span>
          <span>Amount</span>
        </div>

        <div className="border border-slate-200/80 rounded-2xl divide-y divide-slate-100 bg-white overflow-hidden">
          {quote.items.map((item) => {
            const qty = item.quantity && item.quantity > 1 ? item.quantity : 1;
            const lineTotal = Number(item.price_at_time) * qty;
            return (
              <div
                key={item.id}
                className="p-3.5 sm:p-5 flex items-center justify-between gap-3 sm:gap-5 break-inside-avoid"
              >
                <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                  {/* Thumbnail */}
                  <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200 shadow-xs flex items-center justify-center">
                    <img
                      src={item.product?.image_url || DEFAULT_QUOTE_IMAGE}
                      alt={item.product?.name || 'Furniture piece'}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        const target = e.currentTarget as HTMLImageElement;
                        if (target.src !== DEFAULT_QUOTE_IMAGE) {
                          target.src = DEFAULT_QUOTE_IMAGE;
                        }
                      }}
                    />
                  </div>

                  {/* Details */}
                  <div className="space-y-0.5 sm:space-y-1 min-w-0 flex-1">
                    <h3 className="font-display text-sm sm:text-lg md:text-xl font-bold text-slate-900 leading-snug truncate">
                      {item.product.name}{' '}
                      {qty > 1 && (
                        <span className="text-xs sm:text-sm font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200 ml-1 inline-block">
                          × {qty}
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium line-clamp-1">
                      Material: {item.product.material}
                    </p>
                    <p className="text-[11px] text-indigo-600 font-semibold flex flex-wrap items-center gap-x-1.5">
                      <span className="font-mono">Size: {item.product.dimensions}</span>
                      {item.product.more_info && (
                        <span className="text-indigo-700 font-sans font-medium">
                          • {item.product.more_info}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Price - Line Total */}
                <div className="text-right shrink-0">
                  <span className="font-display text-base sm:text-xl font-extrabold text-slate-900">
                    {formatINR(lineTotal)}
                  </span>
                  {qty > 1 && (
                    <p className="text-[10px] sm:text-xs text-slate-400 font-medium">
                      {formatINR(Number(item.price_at_time))} each
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Customization / Order Notes */}
        {quote.order_notes && !isZkEncrypted(quote.order_notes) && (
          <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-200/90 text-left">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block mb-1">
              Customization & Special Instructions
            </span>
            <p className="text-xs sm:text-sm text-slate-800 font-medium italic">
              &ldquo;{quote.order_notes}&rdquo;
            </p>
          </div>
        )}

        {/* Financial Summary */}
        <div className="mt-8 sm:mt-10 pt-5 sm:pt-6 border-t border-slate-100 space-y-3.5">
          <div className="flex items-center justify-between text-sm text-slate-600 font-medium">
            <span>Items Total</span>
            <span className="font-display font-bold text-slate-900 text-base">
              {formatINR(quote.subtotal)}
            </span>
          </div>

          {discountSavings > 0 && (
            <div className="flex items-center justify-between text-sm text-emerald-800 bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200">
              <span className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                {discountLabel}
              </span>
              <span className="font-display font-extrabold text-emerald-700">-{formatINR(discountSavings)}</span>
            </div>
          )}

          {/* Final Total */}
          <div className="pt-4 sm:pt-5 border-t border-slate-200 flex items-baseline justify-between">
            <div>
              <span className="text-xs uppercase tracking-wider text-indigo-600 font-bold block">
                Final Total
              </span>
              <span className="text-[11px] sm:text-xs text-slate-400">
                Delivery and all taxes included
              </span>
            </div>
            <span className="text-2xl sm:text-3xl md:text-4xl font-display font-extrabold text-slate-950 tracking-tight">
              {formatINR(quote.final_price)}
            </span>
          </div>

          {/* Optional Advance Deposit & Balance Due on Delivery */}
          {Boolean(quote.advance_deposit && quote.advance_deposit > 0) && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-emerald-800">
                <span>Advance Token Paid</span>
                <span>{formatINR(quote.advance_deposit!)}</span>
              </div>
              <div className="flex items-center justify-between text-sm sm:text-base font-extrabold text-amber-900 bg-amber-50 p-3.5 rounded-2xl border border-amber-200">
                <span className="uppercase text-xs tracking-wider font-bold">Balance Due on Delivery</span>
                <span className="font-display font-extrabold text-amber-900">
                  {formatINR(Math.max(0, quote.final_price - quote.advance_deposit!))}
                </span>
              </div>
            </div>
          )}

          {/* Status-Aware Notice Banner */}
          {isClosed ? (
            <div className="mt-6 sm:mt-8 p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-left flex items-start gap-3 sm:gap-3.5 shadow-sm">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-display font-bold text-emerald-950 text-xs sm:text-sm md:text-base">
                    Order Confirmed &amp; Booked!
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-200/90 text-emerald-900 text-[10px] sm:text-[11px] font-bold font-mono">
                    ✅ Active Order
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-emerald-900 leading-relaxed font-medium">
                  Thank you for choosing {showroomName}. Your order is confirmed and our showroom team is preparing your pieces for dispatch and white-glove installation.
                </p>
              </div>
            </div>
          ) : isNoDeal ? (
            <div className="mt-6 sm:mt-8 p-4 sm:p-5 rounded-2xl bg-slate-100 border-2 border-slate-300 text-left flex items-start gap-3 sm:gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-slate-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <span className="font-display font-bold text-slate-800 text-xs sm:text-sm md:text-base block">
                  Quote Concluded
                </span>
                <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed font-medium">
                  This quotation has concluded. Please contact our showroom if you would like to explore alternative furniture collections or custom fabrics.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-6 sm:mt-8 p-4 sm:p-5 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-left flex items-start gap-3 sm:gap-3.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-display font-bold text-slate-900 text-xs sm:text-sm md:text-base">
                    Showroom Estimate Notice
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] sm:text-[11px] font-bold font-mono">
                    Prices valid till: {validUntilFormatted}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed font-medium">
                  Quotation prices are valid for 7 days from issue date. Inventory reservation is confirmed upon advance token payment or order booking at the showroom.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Authorized Showroom Signature Block (Inside main white sheet above footer) */}
        {(showroom?.signature_url || showroom?.signatory_name) && (
          <div className="mt-8 pt-6 border-t border-slate-100 flex justify-end">
            <div className="text-right space-y-1.5 min-w-[190px]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                For {showroomName}
              </p>
              {showroom.signature_url && (
                <div className="h-12 flex items-center justify-end">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={showroom.signature_url}
                    alt="Authorized Signature"
                    className="max-h-12 max-w-[160px] object-contain"
                  />
                </div>
              )}
              <div className="border-t border-slate-300 pt-1.5">
                {showroom.signatory_name && (
                  <p className="text-xs font-bold text-slate-900">{showroom.signatory_name}</p>
                )}
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {showroom.signatory_title || 'Authorized Signatory'}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Footer & Actions */}
      <footer className="p-6 sm:p-8 md:p-12 bg-slate-50 border-t border-slate-100 flex flex-col items-center text-center space-y-5 sm:space-y-6">
        <div className="space-y-1.5 max-w-md">
          <p className="text-sm font-display font-bold text-slate-900">
            Thank you for visiting {showroomName}!
          </p>
          <p className="text-xs text-slate-500 leading-relaxed font-normal">
            This quote was prepared for{' '}
            {quote.customer_name && !isZkEncrypted(quote.customer_name) ? (
              <>
                <span className="font-bold text-slate-800">{quote.customer_name}</span>
                {quote.customer_whatsapp && !isZkEncrypted(quote.customer_whatsapp) && (
                  <>
                    {' '}
                    (WhatsApp ending in{' '}
                    <span className="font-mono text-slate-800 font-bold">
                      ••••{quote.customer_whatsapp.slice(-4)}
                    </span>
                    )
                  </>
                )}
              </>
            ) : (
              <>
                <span className="font-bold text-slate-800">Valued Customer</span>
                {quote.customer_whatsapp && !isZkEncrypted(quote.customer_whatsapp) && (
                  <>
                    {' '}
                    (WhatsApp ending in{' '}
                    <span className="font-mono text-slate-800 font-bold">
                      ••••{quote.customer_whatsapp.slice(-4)}
                    </span>
                    )
                  </>
                )}
              </>
            )}
            . Please contact us if you need any assistance.
          </p>
        </div>

        {/* Customer Quick Actions - Instant Booking via WhatsApp & Phone Call */}
        <div className="w-full max-w-md space-y-2.5 no-print">
          <a
            href={whatsappConfirmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/25 active:scale-98 transition"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>{whatsappBtnLabel}</span>
          </a>

          <a
            href={`tel:+91${showroomPhone}`}
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold text-xs sm:text-sm shadow-xs active:scale-98 transition"
          >
            <Phone className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Call Showroom (+91 {showroomPhone})</span>
          </a>
        </div>

        {/* Reassurance Badge */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px] sm:text-xs font-semibold text-slate-600 bg-white px-4 py-2.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
            Free Delivery & Assembly
          </span>
          <span className="text-slate-300">•</span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            5-Year Warranty Guarantee
          </span>
        </div>

        {/* PDF Download Trigger */}
        <div className="w-full sm:w-auto pt-1 no-print">
          <PrintButton label="Save as PDF" className="w-full sm:w-auto" />
        </div>
      </footer>
    </div>
  );
}
