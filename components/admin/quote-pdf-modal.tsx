'use client';

import React, { useState, useRef } from 'react';
import { formatINR } from '@/lib/utils';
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
} from 'lucide-react';
import { PendingQuoteRow } from './pending-quotes-table';

interface QuotePdfModalProps {
  quote: PendingQuoteRow | null;
  onClose: () => void;
}

export function QuotePdfModal({ quote, onClose }: QuotePdfModalProps) {
  const [isLoading, setIsLoading] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  if (!quote) return null;

  const shortRef = (quote.id || 'REF00000').slice(0, 8).toUpperCase();
  const pdfUrl = `/api/quote/${quote.id}/pdf`;
  const pdfFileName = `Alishan_Furnitures_Quote_${shortRef}.pdf`;

  const formattedDate = new Date(quote.created_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const handlePrint = () => {
    try {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
      } else {
        window.open(pdfUrl, '_blank');
      }
    } catch {
      window.open(pdfUrl, '_blank');
    }
  };

  const advanceDeposit = quote.advanceDeposit || 0;
  const balanceDue = Math.max(0, quote.final_price - advanceDeposit);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-600/20">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900 truncate">
                  Quotation PDF Document
                </h3>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
                  #{shortRef}
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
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
              <p className="text-xs text-slate-500 truncate mt-0.5 flex items-center gap-2">
                <span>{quote.customer_name || 'Walk-in Customer'}</span>
                <span>•</span>
                <span className="font-mono">+91 {quote.customer_whatsapp}</span>
                <span>•</span>
                <span>By {quote.staffName}</span>
              </p>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition shadow-2xs cursor-pointer active:scale-95"
              title="Print PDF quotation"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Print</span>
            </button>

            {/* Direct Download Button */}
            <a
              href={pdfUrl}
              download={pdfFileName}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition shadow-2xs active:scale-95"
              title="Download PDF to device"
            >
              <Download className="w-4 h-4 text-indigo-600" />
              <span className="hidden sm:inline">Download</span>
            </a>

            {/* Fullscreen PDF in New Tab */}
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition shadow-2xs active:scale-95"
              title="Open raw PDF in new browser tab"
            >
              <Maximize2 className="w-4 h-4 text-slate-600" />
              <span className="hidden md:inline">Open Fullscreen</span>
            </a>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-transparent transition cursor-pointer"
              title="Close PDF viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body: High-resolution PDF Viewer */}
        <div className="relative flex-1 bg-slate-100 min-h-[480px] sm:min-h-[620px] overflow-hidden flex flex-col">
          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/90 backdrop-blur-xs z-10 space-y-3">
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
              <p className="text-xs font-bold text-slate-600">
                Rendering Alishan Furnitures PDF Quote...
              </p>
            </div>
          )}

          {/* Embedded Native PDF Viewer */}
          <iframe
            ref={iframeRef}
            src={`${pdfUrl}#toolbar=1&navpanes=0`}
            onLoad={() => setIsLoading(false)}
            className="w-full flex-1 border-0"
            title={`Quote PDF #${shortRef}`}
          />

          {/* Quick Summary Strip (Mobile-first responsive assurance) */}
          <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-3 sm:gap-4 overflow-x-auto py-0.5">
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">
                  Items
                </span>
                <span className="font-bold text-slate-800 whitespace-nowrap">
                  {quote.itemsSummary}
                </span>
              </div>
              <div className="h-6 w-px bg-slate-200 shrink-0" />
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase block">
                  Final Quote
                </span>
                <span className="font-display font-extrabold text-indigo-700 whitespace-nowrap">
                  {formatINR(quote.final_price)}
                </span>
              </div>
              {advanceDeposit > 0 && (
                <>
                  <div className="h-6 w-px bg-slate-200 shrink-0" />
                  <div>
                    <span className="text-[10px] text-emerald-600 font-bold uppercase block">
                      Token Paid
                    </span>
                    <span className="font-display font-bold text-emerald-700 whitespace-nowrap">
                      {formatINR(advanceDeposit)}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-slate-200 shrink-0" />
                  <div>
                    <span className="text-[10px] text-amber-600 font-bold uppercase block">
                      Due On Delivery
                    </span>
                    <span className="font-display font-bold text-amber-700 whitespace-nowrap">
                      {formatINR(balanceDue)}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`tel:+91${quote.customer_whatsapp.replace(/\D/g, '')}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
              >
                <Phone className="w-3.5 h-3.5 text-indigo-600" />
                <span>+91 {quote.customer_whatsapp}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
