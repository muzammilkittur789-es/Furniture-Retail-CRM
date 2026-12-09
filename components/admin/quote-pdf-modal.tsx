'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { formatINR, extractValidIndianPhone, isWalkInSaleRecord } from '@/lib/utils';
import {
  FileText,
  X,
  Download,
  Printer,
  Maximize2,
  Phone,
  User,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Loader2,
  Sparkles,
  Layers,
  Truck,
  Check,
} from 'lucide-react';
import type { ShowroomConfig } from '@/lib/types/database';
import { PendingQuoteRow } from './pending-quotes-table';

interface QuotePdfModalProps {
  quote: PendingQuoteRow | null;
  showroom?: ShowroomConfig;
  onClose: () => void;
}

export function QuotePdfModal({ quote, showroom, onClose }: QuotePdfModalProps) {
  const showroomName = showroom?.name || 'Alishan Furnitures';
  const showroomShortCode = showroom?.short_code || 'AF';
  const showroomTagline = showroom?.tagline || 'Luxury Living • Dining • Bedroom Collections';
  const showroomAddress = showroom?.address || 'Old Hubli Road, Karnataka';
  const showroomPhone = showroom?.phone || showroom?.whatsapp_number || '7676482481';
  const [viewMode, setViewMode] = useState<'document' | 'raw_pdf'>('document');
  const [isPdfLoading, setIsPdfLoading] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const printableAreaRef = useRef<HTMLDivElement>(null);

  // Safety timer: Never leave spinner stuck indefinitely on mobile browsers
  useEffect(() => {
    if (viewMode === 'raw_pdf') {
      setIsPdfLoading(true);
      const timer = setTimeout(() => {
        setIsPdfLoading(false);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [viewMode]);

  if (!quote) return null;

  const shortRef = (quote.id || 'REF00000').slice(0, 8).toUpperCase();
  const pdfUrl = `/api/quote/${quote.id}/pdf`;
  const pdfPrefix = showroomName.replace(/[^a-zA-Z0-9]+/g, '_');
  const pdfFileName = `${pdfPrefix}_Quote_${shortRef}.pdf`;

  const formattedDate = new Date(quote.created_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const validUntilDate = new Date(
    new Date(quote.created_at).getTime() + 7 * 24 * 60 * 60 * 1000
  ).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const advanceDeposit = Number(quote.advanceDeposit || 0);
  const finalPrice = Number(quote.final_price || 0);
  const subtotal = Number(quote.subtotal || finalPrice);
  const balanceDue = Math.max(0, finalPrice - advanceDeposit);
  const discountSavings = Math.max(0, subtotal - finalPrice);

  // Resolve item details
  const rawItems = (quote as any).items || (quote as any).quote_items || [];
  const itemsList =
    Array.isArray(rawItems) && rawItems.length > 0
      ? rawItems.map((it: any, idx: number) => {
          const prod = it.product || it;
          const qty = it.quantity || 1;
          const unitPrice = Number(it.price_at_time || it.price || prod.price || 0);
          return {
            id: it.id || `item-${idx}`,
            name: prod.name || it.name || quote.itemsSummary || 'Handcrafted Luxury Furniture',
            material: prod.material || it.material || 'Solid Teak Wood & Premium Finish',
            dimensions: prod.dimensions || it.dimensions || 'Showroom Standard Size',
            imageUrl:
              prod.image_url ||
              it.image_url ||
              'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80',
            price: unitPrice,
            quantity: qty,
            totalPrice: unitPrice > 0 ? unitPrice * qty : finalPrice,
          };
        })
      : [
          {
            id: 'item-0',
            name: quote.itemsSummary || 'Handcrafted Luxury Furniture',
            material: 'Solid Teak Wood & Showroom Quality Finish',
            dimensions: 'Showroom Specifications',
            imageUrl:
              'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80',
            price: finalPrice,
            quantity: quote.itemsCount || 1,
            totalPrice: finalPrice,
          },
        ];

  const handlePrint = () => {
    try {
      if (viewMode === 'raw_pdf' && iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
      } else {
        window.print();
      }
    } catch {
      window.open(pdfUrl, '_blank');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-3.5 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-600/20">
              <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h3 className="font-display font-extrabold text-sm sm:text-base md:text-lg text-slate-900 truncate">
                  Official Quotation
                </h3>
                <span className="font-mono text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
                  #{shortRef}
                </span>
                <span
                  className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                    quote.status === 'closed'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : quote.status === 'contacted'
                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                      : quote.status === 'no_deal'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {quote.status === 'closed'
                    ? '✅ Sold'
                    : quote.status === 'contacted'
                    ? '📞 Called'
                    : quote.status === 'no_deal'
                    ? '❌ No deal'
                    : '⏳ Pending'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                <span className="font-bold text-slate-700">{quote.customer_name || 'Walk-in Customer'}</span>
                {extractValidIndianPhone(quote.customer_whatsapp) ? (
                  <>
                    <span>•</span>
                    <span className="font-mono">+91 {extractValidIndianPhone(quote.customer_whatsapp)}</span>
                  </>
                ) : isWalkInSaleRecord(quote) ? (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-emerald-700">Walk-In Sale</span>
                  </>
                ) : null}
                <span>•</span>
                <span>By {quote.staffName}</span>
              </p>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* View Mode Toggle (Document vs Raw PDF) */}
            <div className="hidden sm:inline-flex p-0.5 bg-slate-200/80 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('document')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'document'
                    ? 'bg-white text-indigo-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Document
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw_pdf')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'raw_pdf'
                    ? 'bg-white text-indigo-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Raw PDF
              </button>
            </div>

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition shadow-2xs cursor-pointer active:scale-95"
              title="Print official quotation"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden md:inline">Print</span>
            </button>

            {/* Direct Download Button */}
            <a
              href={pdfUrl}
              download={pdfFileName}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition shadow-2xs active:scale-95"
              title="Download official PDF file to device"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Download PDF</span>
            </a>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer ml-1"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="relative flex-1 bg-slate-50 min-h-[460px] sm:min-h-[580px] overflow-y-auto">
          {viewMode === 'raw_pdf' ? (
            /* Raw PDF Viewer Tab */
            <div className="w-full h-full min-h-[500px] flex flex-col relative bg-slate-100">
              {isPdfLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/90 z-10 space-y-3 p-6 text-center">
                  <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
                  <p className="text-xs font-bold text-slate-700">
                    Loading PDF Document #{shortRef}...
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-xs">
                    If your browser doesn&apos;t support inline PDF embeds, use the &ldquo;Document&rdquo; view or &ldquo;Download PDF&rdquo;.
                  </p>
                </div>
              )}
              <iframe
                ref={iframeRef}
                src={`${pdfUrl}#toolbar=1&navpanes=0`}
                onLoad={() => setIsPdfLoading(false)}
                className="w-full h-full min-h-[500px] flex-1 border-0"
                title={`Quote PDF #${shortRef}`}
              />
            </div>
          ) : (
            /* Visual High-Resolution Quote Document (Always renders instantly on all mobile/desktop browsers) */
            <div ref={printableAreaRef} className="p-3 sm:p-6 md:p-8 max-w-3xl mx-auto space-y-6">
              {/* Paper Quote Sheet */}
              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-7 md:p-9 space-y-6">
                {/* Header Branding & Quote Meta */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-100">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {showroom?.logo_url ? (
                        <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 p-0.5 flex items-center justify-center overflow-hidden shadow-xs shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={showroom.logo_url}
                            alt={`${showroomName} logo`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-display font-extrabold text-sm shadow-xs shrink-0">
                          {showroomShortCode}
                        </div>
                      )}
                      <span className="font-display font-extrabold text-lg sm:text-xl text-slate-900 tracking-tight uppercase">
                        {showroomName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      {showroomTagline}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Showroom: {showroomAddress} • Phone: +91 {showroomPhone}
                    </p>
                  </div>

                  <div className="text-left sm:text-right space-y-1 shrink-0 bg-slate-50 sm:bg-transparent p-3 sm:p-0 rounded-2xl border sm:border-0 border-slate-100">
                    <div className="inline-block px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80 text-indigo-800 font-mono text-xs font-bold">
                      PRICE QUOTE #{shortRef}
                    </div>
                    <div className="text-xs text-slate-500 font-medium">
                      Date: <strong className="text-slate-800">{formattedDate}</strong>
                    </div>
                    <div className="text-[11px] text-slate-400 font-medium">
                      Valid Till: <span className="font-semibold text-slate-600">{validUntilDate}</span>
                    </div>
                  </div>
                </div>

                {/* Customer & Salesperson Info Card */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 sm:p-4 rounded-2xl bg-slate-50/80 border border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                      Customer Details
                    </span>
                    <p className="font-bold text-slate-900 text-sm">
                      {quote.customer_name || 'Walk-in Customer'}
                    </p>
                    {extractValidIndianPhone(quote.customer_whatsapp) ? (
                      <a
                        href={`tel:+91${extractValidIndianPhone(quote.customer_whatsapp)}`}
                        className="inline-flex items-center gap-1 font-mono text-indigo-700 hover:text-indigo-900 font-semibold mt-0.5"
                      >
                        <Phone className="w-3 h-3 text-indigo-600" />
                        +91 {extractValidIndianPhone(quote.customer_whatsapp)}
                      </a>
                    ) : (
                      <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase mt-1">
                        Walk-In Sale
                      </span>
                    )}
                  </div>

                  <div className="sm:text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                      Prepared By
                    </span>
                    <p className="font-bold text-slate-900 text-sm">
                      {quote.staffName}
                    </p>
                    <p className="text-slate-500 text-[11px] mt-0.5">
                      Showroom Sales &amp; Design Consultant
                    </p>
                  </div>
                </div>

                {/* Items List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider px-1">
                    <span>Furniture Pieces ({itemsList.length})</span>
                    <span>Amount</span>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white">
                    {itemsList.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="p-3 sm:p-4 flex items-center justify-between gap-3 hover:bg-slate-50/50 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.imageUrl && (
                            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200 relative">
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="min-w-0">
                            <h4 className="font-display font-bold text-xs sm:text-sm text-slate-900 truncate">
                              {item.name}
                            </h4>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {item.material}
                            </p>
                            {item.dimensions && (
                              <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                                {item.dimensions}
                              </p>
                            )}
                            {item.quantity > 1 && (
                              <span className="inline-block text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200 mt-1">
                                Qty: {item.quantity} × {formatINR(item.price)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="font-display font-bold text-xs sm:text-sm text-slate-900 block">
                            {formatINR(item.totalPrice)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Customization Notes (if any) */}
                {quote.orderNotes && (
                  <div className="p-3 sm:p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-xs">
                    <span className="font-bold text-indigo-900 block mb-0.5">
                      Customization &amp; Delivery Instructions:
                    </span>
                    <p className="text-indigo-800 italic leading-relaxed">
                      &ldquo;{quote.orderNotes}&rdquo;
                    </p>
                  </div>
                )}

                {/* Financial Summary & Halal Price Breakdown */}
                <div className="pt-2">
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal (Catalogue Value)</span>
                      <span className="font-semibold text-slate-900">{formatINR(subtotal)}</span>
                    </div>

                    {discountSavings > 0 && (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>Showroom Agreed Discount</span>
                        <span className="font-bold">- {formatINR(discountSavings)}</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-sm">
                      <span className="font-display font-extrabold text-slate-900">
                        Final Agreed Price
                      </span>
                      <span className="font-display font-extrabold text-base sm:text-lg text-indigo-700">
                        {formatINR(finalPrice)}
                      </span>
                    </div>

                    {advanceDeposit > 0 && (
                      <>
                        <div className="flex justify-between text-emerald-700 pt-1 border-t border-slate-200/60 font-medium">
                          <span>Token Advance Received</span>
                          <span className="font-bold">- {formatINR(advanceDeposit)}</span>
                        </div>
                        <div className="flex justify-between items-center text-amber-800 font-bold bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                          <span>Remaining Balance (Due On Delivery)</span>
                          <span className="font-display text-sm sm:text-base text-amber-900">
                            {formatINR(balanceDue)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Authorized Signature Block */}
                {(showroom?.signature_url || showroom?.signatory_name) && (
                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <div className="text-right space-y-1 min-w-[160px]">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        For {showroomName}
                      </p>
                      {showroom.signature_url && (
                        <div className="h-11 flex items-center justify-end">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={showroom.signature_url}
                            alt="Authorized Signature"
                            className="max-h-11 max-w-[150px] object-contain"
                          />
                        </div>
                      )}
                      <div className="border-t border-slate-300 pt-1">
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

                {/* Reassurance & Terms Footer */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
                  <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>5-Year Warranty Guarantee</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-indigo-700 font-medium">
                    <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Free White-Glove Delivery &amp; Assembly</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Sticky Bar */}
        <div className="p-3 sm:p-4 bg-white border-t border-slate-200 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 sm:gap-4 truncate">
            <span className="text-[10px] text-slate-400 font-bold uppercase hidden sm:inline">
              Summary:
            </span>
            <span className="font-bold text-slate-800 truncate">
              {quote.itemsSummary}
            </span>
            <span className="font-display font-extrabold text-indigo-700 shrink-0">
              {formatINR(finalPrice)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
              title="Open raw PDF file in full browser tab"
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Open Fullscreen PDF</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
