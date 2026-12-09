'use client';

import React, { useState, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ShowroomConfig } from '@/lib/types/database';
import { updateShowroomBrandingAction } from '@/app/(admin)/admin/actions';
import {
  Stamp,
  Upload,
  PenTool,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Eraser,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';

interface ShowroomBrandingClientProps {
  showroom: ShowroomConfig;
}

async function compressImageToPngDataUrl(file: File, maxDimension: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas rendering unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ShowroomBrandingClient({ showroom }: ShowroomBrandingClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [logoUrl, setLogoUrl] = useState<string | null>(showroom.logo_url || null);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(showroom.signature_url || null);
  const [signatoryName, setSignatoryName] = useState<string>(
    showroom.signatory_name ?? showroom.owner_name ?? ''
  );
  const [signatoryTitle, setSignatoryTitle] = useState<string>(
    showroom.signatory_title ?? 'Authorized Signatory'
  );

  const [sigMode, setSigMode] = useState<'draw' | 'upload'>('draw');
  const [hasDrawnInk, setHasDrawnInk] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasDrawnInk(true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {}
    if (canvasRef.current && hasDrawnInk) {
      setSignatureUrl(canvasRef.current.toDataURL('image/png'));
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawnInk(false);
    setSignatureUrl(null);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const pngDataUrl = await compressImageToPngDataUrl(file, 360);
      setLogoUrl(pngDataUrl);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to process logo image.' });
    }
    e.target.value = '';
  };

  const handleSignatureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const pngDataUrl = await compressImageToPngDataUrl(file, 440);
      setSignatureUrl(pngDataUrl);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to process signature image.' });
    }
    e.target.value = '';
  };

  const handleSaveBranding = () => {
    setFeedback(null);
    const activeDrawnSig =
      sigMode === 'draw' && hasDrawnInk && canvasRef.current
        ? canvasRef.current.toDataURL('image/png')
        : signatureUrl;

    startTransition(async () => {
      const res = await updateShowroomBrandingAction({
        logoUrl,
        signatureUrl: activeDrawnSig,
        signatoryName,
        signatoryTitle,
      });

      if (res.success) {
        if (res.showroom?.logo_url !== undefined) setLogoUrl(res.showroom.logo_url);
        if (res.showroom?.signature_url !== undefined) setSignatureUrl(res.showroom.signature_url);
        setFeedback({
          type: 'ok',
          text: 'Showroom Logo & Quote Signature saved! All future quote PDFs and customer quote links now use this branding.',
        });
        router.refresh();
      } else {
        setFeedback({ type: 'err', text: res.error || 'Could not save branding settings.' });
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-indigo-600 block mb-1">
            Official Letterhead &amp; Signatory
          </span>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-slate-900">
            Showroom Quote Branding
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Upload your showroom logo and authorized person&apos;s signature to appear automatically on every WhatsApp Quote PDF and web quote.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveBranding}
          disabled={isPending}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-brand transition cursor-pointer shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>{isPending ? 'Saving Branding...' : 'Save Logo & Signature'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border flex items-start gap-2.5 text-xs sm:text-sm font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Showroom Logo */}
        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">Showroom Logo</h2>
                <p className="text-xs text-slate-500">Shown on PDF quotes, customer links &amp; headers</p>
              </div>
            </div>
            {logoUrl && (
              <button
                type="button"
                onClick={() => setLogoUrl(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 shadow-xs p-2">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt={`${showroom.name} logo`} className="w-full h-full object-contain" />
              ) : (
                <div className="w-full h-full rounded-xl bg-indigo-600 text-white font-display font-bold text-2xl flex items-center justify-center">
                  {showroom.short_code}
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-center sm:text-left">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{logoUrl ? 'Change Logo Image' : 'Upload Logo (PNG / JPG)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Square or horizontal logo works best. Automatically optimized for crisp A4 PDF printing.
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: Authorized Signature */}
        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Stamp className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Authorized Quote Signature
                </h2>
                <p className="text-xs text-slate-500">Appears cleanly at the bottom of official quotes</p>
              </div>
            </div>
            {signatureUrl && (
              <button
                type="button"
                onClick={handleClearCanvas}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSigMode('draw')}
              className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                sigMode === 'draw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Draw Signature</span>
            </button>
            <button
              type="button"
              onClick={() => setSigMode('upload')}
              className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                sigMode === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Signature Image</span>
            </button>
          </div>

          {sigMode === 'draw' ? (
            <div className="space-y-2">
              <div className="relative rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={520}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className="w-full h-36 touch-none cursor-crosshair block"
                />
                {!hasDrawnInk && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 font-medium">
                    Sign here with finger or mouse
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Clear Pad</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2.5">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Upload Signature / Stamp (PNG / JPG)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleSignatureFileChange}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-slate-500">
                Use a transparent PNG or clean white-background signature scan.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Signatory Person&apos;s Name
              </label>
              <input
                type="text"
                value={signatoryName}
                onChange={(e) => setSignatoryName(e.target.value)}
                placeholder="e.g. Muzammil Kittur"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Designation / Label
              </label>
              <input
                type="text"
                value={signatoryTitle}
                onChange={(e) => setSignatoryTitle(e.target.value)}
                placeholder="Authorized Signatory"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:border-indigo-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live Quote Preview Strip */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Live Quote Letterhead &amp; Signature Preview
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 p-5 sm:p-6 bg-slate-50/50 space-y-6">
          {/* Header Preview */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 p-1 flex items-center justify-center overflow-hidden shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoUrl} alt="Preview Logo" className="w-full h-full object-contain" />
                </div>
              ) : (
                <span className="w-12 h-12 rounded-2xl bg-indigo-600 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                  {showroom.short_code}
                </span>
              )}
              <div>
                <p className="font-display font-extrabold text-base text-slate-900 uppercase">
                  {showroom.name}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                  {showroom.tagline || 'Furniture Showroom'}
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold uppercase">
              Price Quote
            </span>
          </div>

          {/* Signature Footer Preview */}
          <div className="flex items-end justify-between gap-4 pt-2">
            <p className="text-[11px] text-slate-500 max-w-xs">
              This quote is generated electronically with official showroom authorization.
            </p>
            <div className="text-right space-y-1 min-w-[160px]">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                For {showroom.name}
              </p>
              <div className="h-12 flex items-center justify-end">
                {signatureUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={signatureUrl}
                    alt="Signature Preview"
                    className="max-h-12 max-w-[150px] object-contain"
                  />
                ) : (
                  <span className="text-[11px] italic text-slate-300">No signature uploaded yet</span>
                )}
              </div>
              <div className="border-t border-slate-300 pt-1">
                {signatoryName && (
                  <p className="text-xs font-bold text-slate-900">{signatoryName}</p>
                )}
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  {signatoryTitle || 'Authorized Signatory'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
