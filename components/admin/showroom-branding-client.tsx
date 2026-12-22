'use client';

import React, { useEffect, useState, useRef, useTransition } from 'react';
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
  Crop,
  FileCheck2,
  X,
} from 'lucide-react';
import { ImageCropModal } from '@/components/admin/image-crop-modal';

interface ShowroomBrandingClientProps {
  showroom: ShowroomConfig;
}

async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

function exportTrimmedSignatureFromCanvas(source: HTMLCanvasElement): string {
  const ctx = source.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  const { width, height } = source;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (imgData[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return source.toDataURL('image/png');
  }

  const pad = 16;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const trimmed = document.createElement('canvas');
  trimmed.width = Math.max(120, sw);
  trimmed.height = Math.max(48, sh);
  const tCtx = trimmed.getContext('2d');
  if (!tCtx) return source.toDataURL('image/png');
  tCtx.drawImage(source, sx, sy, sw, sh, (trimmed.width - sw) / 2, (trimmed.height - sh) / 2, sw, sh);
  return trimmed.toDataURL('image/png');
}

export function ShowroomBrandingClient({ showroom }: ShowroomBrandingClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSavingAction, setIsSavingAction] = useState(false);

  const [logoUrl, setLogoUrl] = useState<string | null>(showroom.logo_url || null);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(showroom.signature_url || null);
  const [sessionOriginalLogo, setSessionOriginalLogo] = useState<string | null>(null);
  const [sessionOriginalSignature, setSessionOriginalSignature] = useState<string | null>(null);
  const [signatoryName, setSignatoryName] = useState<string>(
    showroom.signatory_name ?? showroom.owner_name ?? ''
  );
  const [signatoryTitle, setSignatoryTitle] = useState<string>(
    showroom.signatory_title ?? 'Authorized Signatory'
  );

  const busy = isPending || isSavingAction;

  useEffect(() => {
    if (!isSavingAction) {
      setLogoUrl(showroom.logo_url || null);
      setSignatureUrl(showroom.signature_url || null);
    }
  }, [showroom.logo_url, showroom.signature_url, isSavingAction]);

  const [sigMode, setSigMode] = useState<'draw' | 'upload'>('draw');
  const [hasDrawnInk, setHasDrawnInk] = useState(false);
  const [drawnConfirmed, setDrawnConfirmed] = useState(false);
  const [pendingDrawnConfirm, setPendingDrawnConfirm] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cropSession, setCropSession] = useState<{
    mode: 'logo' | 'signature';
    src: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const hasDrawnInkRef = useRef(false);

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
    hasDrawnInkRef.current = true;
    setHasDrawnInk(true);
    setDrawnConfirmed(false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {}
    if (canvasRef.current && hasDrawnInkRef.current) {
      setSignatureUrl(exportTrimmedSignatureFromCanvas(canvasRef.current));
    }
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasDrawnInkRef.current = false;
    setHasDrawnInk(false);
    setDrawnConfirmed(false);
    setPendingDrawnConfirm(null);
    setSessionOriginalSignature(null);
    setSignatureUrl(null);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSessionOriginalLogo(dataUrl);
      setCropSession({ mode: 'logo', src: dataUrl });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to read logo image.' });
    }
    e.target.value = '';
  };

  const handleSignatureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSessionOriginalSignature(dataUrl);
      setCropSession({ mode: 'signature', src: dataUrl });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to read signature image.' });
    }
    e.target.value = '';
  };

  const commitBrandingSave = async (
    nextSignatureUrl: string | null,
    nextLogoUrl: string | null = logoUrl,
    customOkMessage?: string
  ): Promise<{ success: boolean; error?: string }> => {
    setFeedback(null);
    setIsSavingAction(true);
    try {
      const res = await updateShowroomBrandingAction(
        {
          logoUrl: nextLogoUrl,
          signatureUrl: nextSignatureUrl,
          signatoryName,
          signatoryTitle,
        },
        showroom.id
      );

      if (res.success) {
        setLogoUrl(res.showroom?.logo_url !== undefined ? res.showroom.logo_url : nextLogoUrl);
        setSignatureUrl(
          res.showroom?.signature_url !== undefined ? res.showroom.signature_url : nextSignatureUrl
        );
        setDrawnConfirmed(true);
        setPendingDrawnConfirm(null);
        setFeedback({
          type: 'ok',
          text:
            customOkMessage ||
            'Showroom Logo & Quote Signature saved! All future quote PDFs and customer quote links now use this branding.',
        });
        startTransition(() => {
          router.refresh();
        });
        return { success: true };
      } else {
        const errMsg = res.error || 'Could not save branding settings.';
        setPendingDrawnConfirm(null);
        setFeedback({ type: 'err', text: errMsg });
        return { success: false, error: errMsg };
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Upload failed or timed out. Please try cropping again.';
      setPendingDrawnConfirm(null);
      setFeedback({ type: 'err', text: errMsg });
      return { success: false, error: errMsg };
    } finally {
      setIsSavingAction(false);
    }
  };

  const handleOpenDrawnConfirmation = () => {
    if (!canvasRef.current || !hasDrawnInk) return;
    const trimmed = exportTrimmedSignatureFromCanvas(canvasRef.current);
    setSignatureUrl(trimmed);
    setPendingDrawnConfirm(trimmed);
  };

  const handleSaveBranding = () => {
    setFeedback(null);
    if (sigMode === 'draw' && hasDrawnInk && !drawnConfirmed && canvasRef.current) {
      handleOpenDrawnConfirmation();
      return;
    }
    commitBrandingSave(signatureUrl);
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
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-brand transition cursor-pointer shrink-0"
        >
          <Sparkles className="w-4 h-4" />
          <span>{busy ? 'Saving Branding...' : 'Save Logo & Signature'}</span>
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
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug">
                  Showroom Logo
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Shown on PDF quotes, customer links &amp; headers
                </p>
              </div>
            </div>
            {logoUrl && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setSessionOriginalLogo(null);
                  setLogoUrl(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200/80 text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer focus:outline-none"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={logoUrl} src={logoUrl} alt={`${showroom.name} logo`} className="w-full h-full object-contain" />
              ) : (
                <div className="w-full h-full bg-indigo-600 text-white font-display font-bold text-2xl flex items-center justify-center">
                  {showroom.short_code}
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-center sm:text-left min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-2xs transition cursor-pointer">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                </label>

                {logoUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setCropSession({ mode: 'logo', src: sessionOriginalLogo || logoUrl })}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer focus:outline-none"
                  >
                    <Crop className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Crop Logo</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Crop, zoom &amp; rotate cleanly before saving for crisp A4 PDF quotes.
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: Authorized Signature */}
        <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <Stamp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-snug">
                  Authorized Quote Signature
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Appears cleanly at the bottom of official quotes
                </p>
              </div>
            </div>
            {signatureUrl && (
              <button
                type="button"
                onClick={handleClearCanvas}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer focus:outline-none"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Remove</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100/90 p-1 border border-slate-200/60">
            <button
              type="button"
              onClick={() => setSigMode('draw')}
              className={`px-2.5 py-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
                sigMode === 'draw'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/70'
                  : 'text-slate-500 hover:text-slate-800 border border-transparent'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 shrink-0" />
              <span>Draw Signature</span>
            </button>
            <button
              type="button"
              onClick={() => setSigMode('upload')}
              className={`px-2.5 py-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
                sigMode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/70'
                  : 'text-slate-500 hover:text-slate-800 border border-transparent'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Upload Image</span>
            </button>
          </div>

          {sigMode === 'draw' ? (
            <div className="space-y-2.5">
              <div className="relative rounded-2xl border border-slate-200 bg-slate-50/40 shadow-inner overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={520}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className="w-full h-36 touch-none cursor-crosshair block"
                />
                {/* Subtle Signature Baseline Guide */}
                <div className="pointer-events-none absolute inset-x-6 bottom-6 border-b border-dashed border-slate-200/90" />
                {!hasDrawnInk && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 font-medium">
                    Sign here with finger or mouse
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
                {drawnConfirmed ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg self-start sm:self-auto">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Drawn Signature Uploaded</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    {hasDrawnInk ? 'Ready — confirm before uploading' : 'Draw cleanly above the line'}
                  </span>
                )}

                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    disabled={isPending}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap transition cursor-pointer disabled:opacity-50 focus:outline-none"
                  >
                    <Eraser className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                    <span>Clear</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenDrawnConfirmation}
                    disabled={!hasDrawnInk || isPending}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold whitespace-nowrap transition shadow-xs cursor-pointer focus:outline-none"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Confirm Signature</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-center space-y-3">
              {signatureUrl && (
                <div className="mx-auto max-w-[260px] h-16 rounded-xl bg-white border border-slate-200 px-3 py-1.5 flex items-center justify-center overflow-hidden shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={signatureUrl}
                    alt="Uploaded signature preview"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap transition shadow-2xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{signatureUrl ? 'Change Image' : 'Upload Signature'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSignatureFileChange}
                    className="hidden"
                  />
                </label>

                {signatureUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setCropSession({ mode: 'signature', src: sessionOriginalSignature || signatureUrl })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap transition cursor-pointer focus:outline-none"
                  >
                    <Crop className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Crop Signature</span>
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-500">
                Includes interactive cropping &amp; rotation before saving.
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

      {/* Executive Live Quote Letterhead & Signature Preview */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-7 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Live Quote Letterhead &amp; Signature Preview
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
            <FileCheck2 className="w-3 h-3" />
            <span>Matches A4 PDF &amp; Customer Link</span>
          </span>
        </div>

        {/* Miniature Executive Sheet */}
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
          {/* Dual-Tone Top Brand Edge */}
          <div className="h-1.5 w-full bg-gradient-to-r from-slate-900 via-indigo-700 to-indigo-500" />

          <div className="p-4 sm:p-6 space-y-5">
            {/* Masthead */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {logoUrl ? (
                  <div className="w-12 h-12 rounded-xl border border-slate-200/90 bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img key={logoUrl} src={logoUrl} alt="Preview Logo" className="w-full h-full object-contain" />
                  </div>
                ) : (
                  <span className="w-12 h-12 rounded-xl bg-indigo-600 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                    {showroom.short_code}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="font-display font-extrabold text-sm sm:text-base text-slate-900 uppercase tracking-tight leading-snug truncate">
                    {showroom.name}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 line-clamp-1">
                    {showroom.tagline || 'Furniture Showroom'}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 hidden sm:block">
                    Official Showroom Estimate &amp; Specification Sheet
                  </p>
                </div>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 bg-slate-50 sm:bg-transparent px-3 py-2 sm:p-0 rounded-xl border sm:border-0 border-slate-100">
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">
                  Price Quotation
                </span>
                <div className="text-right">
                  <p className="text-[11px] font-mono font-bold text-slate-800 whitespace-nowrap">
                    Quote #8F4C29A1
                  </p>
                </div>
              </div>
            </div>

            {/* Compact Sample Specification Strip */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                <span className="font-semibold text-slate-700 truncate">
                  Sample Itemized Furniture &amp; Showroom Discount Breakdown
                </span>
              </div>
              <span className="font-display font-extrabold text-slate-900 shrink-0 tabular-nums">
                ₹2,37,500
              </span>
            </div>

            {/* Bottom Split: Terms Note (Left) + Authorized Signatory (Right) */}
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 border-l-4 border-l-amber-500 text-left space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 block">
                  Estimate Validity
                </span>
                <p className="text-[11px] text-amber-800/90 leading-relaxed">
                  Generated electronically with official showroom authorization. Prices valid for 7 days from issue date.
                </p>
              </div>

              <div className="flex flex-col items-end text-right pt-1">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  For {showroom.name}
                </p>
                <div className="h-12 w-44 flex items-center justify-end mt-1 overflow-hidden">
                  {signatureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={signatureUrl}
                      alt="Signature Preview"
                      className="max-h-12 max-w-[165px] object-contain"
                    />
                  ) : (
                    <span className="text-[11px] italic text-slate-300">No signature added yet</span>
                  )}
                </div>
                <div className="w-48 border-t border-slate-300 pt-1.5 mt-1">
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

      {/* Drawn Signature Confirmation Modal */}
      {pendingDrawnConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !busy && setPendingDrawnConfirm(null)}
        >
          <div
            className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Confirm Signature Upload
                </span>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  Upload Drawn Signature?
                </h3>
                <p className="text-xs text-slate-500">
                  This signature will be uploaded and displayed on all official quote PDFs and customer links.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingDrawnConfirm(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                aria-label="Cancel signature upload"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-end text-right space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                For {showroom.name}
              </p>
              <div className="w-full h-20 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingDrawnConfirm}
                  alt="Drawn signature preview"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="pt-1">
                {signatoryName && (
                  <p className="text-xs font-bold text-slate-900">{signatoryName}</p>
                )}
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {signatoryTitle || 'Authorized Signatory'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingDrawnConfirm(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Keep Drawing
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => commitBrandingSave(pendingDrawnConfirm)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{busy ? 'Uploading...' : 'Confirm & Upload'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Crop Modal */}
      {cropSession && (
        <ImageCropModal
          imageSrc={cropSession.src}
          mode={cropSession.mode}
          onCancel={() => !busy && setCropSession(null)}
          onApply={async (croppedDataUrl) => {
            const currentMode = cropSession.mode;
            const res =
              currentMode === 'logo'
                ? await commitBrandingSave(
                    signatureUrl,
                    croppedDataUrl,
                    'Showroom Logo cropped and saved! All future quote PDFs and headers now use the updated logo.'
                  )
                : await commitBrandingSave(
                    croppedDataUrl,
                    logoUrl,
                    'Authorized Signature cropped and saved! All future quote PDFs and links now use this signature.'
                  );

            if (res.success) {
              if (currentMode === 'signature') {
                hasDrawnInkRef.current = false;
                setHasDrawnInk(false);
                setDrawnConfirmed(true);
              }
              setCropSession(null);
            }
            return res;
          }}
        />
      )}
    </div>
  );
}
