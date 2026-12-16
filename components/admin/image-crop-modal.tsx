'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Eraser,
  Loader2,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';

export interface ImageCropModalProps {
  imageSrc: string;
  mode: 'logo' | 'signature';
  onCancel: () => void;
  onApply: (croppedPngDataUrl: string) => void;
}

interface CropRect {
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const ASPECT_PRESETS: Record<'logo' | 'signature', { label: string; ratio: number | null }[]> = {
  logo: [
    { label: 'Free Crop', ratio: null },
    { label: '1:1 Square', ratio: 1 },
    { label: '16:9 Wide', ratio: 16 / 9 },
  ],
  signature: [
    { label: 'Free Crop', ratio: null },
    { label: '3:1 Signature', ratio: 3 },
    { label: '2:1 Compact', ratio: 2 },
  ],
};

/**
 * Strips light paper / off-white backgrounds while boosting dark ink for crisp transparent signatures.
 */
function applyPaperCleanup(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    if (luma > 165 && chroma < 42) {
      d[i + 3] = 0;
    } else if (luma > 135 && chroma < 35) {
      const fade = Math.max(0, Math.min(1, (165 - luma) / 30));
      d[i + 3] = Math.round(a * fade);
      d[i] = Math.round(r * 0.65);
      d[i + 1] = Math.round(g * 0.65);
      d[i + 2] = Math.round(b * 0.72);
    } else if (luma < 120) {
      d[i] = Math.max(0, Math.round(r * 0.75));
      d[i + 1] = Math.max(0, Math.round(g * 0.75));
      d[i + 2] = Math.max(0, Math.round(b * 0.82));
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function buildCenteredAspectCrop(
  imgW: number,
  imgH: number,
  ratio: number | null
): CropRect {
  if (!ratio) {
    return { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
  }
  const imgRatio = imgW / Math.max(1, imgH);
  let w = 0.82;
  let h = (w * imgRatio) / ratio;
  if (h > 0.84) {
    h = 0.84;
    w = (h * ratio) / imgRatio;
  }
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
}

export function ImageCropModal({
  imageSrc,
  mode,
  onCancel,
  onApply,
}: ImageCropModalProps) {
  const presets = ASPECT_PRESETS[mode];
  const [lockedRatio, setLockedRatio] = useState<number | null>(null);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [cleanPaper, setCleanPaper] = useState<boolean>(mode === 'signature');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  // Working rotated image & dimensions (cached offscreen canvas so export is instantaneous & CORS-clean)
  const [workImage, setWorkImage] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawImgRef = useRef<HTMLImageElement | null>(null);

  const [crop, setCrop] = useState<CropRect>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    handle: DragHandle;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  // Render rawImg into rotated offscreen canvas & display data URL
  const rebuildRotatedWorkCanvas = (
    img: HTMLImageElement,
    deg: number,
    nextLockedRatio: number | null
  ) => {
    const rad = (deg * Math.PI) / 180;
    const quarter = Math.abs(deg % 180) === 90;
    const srcW = quarter ? img.height : img.width;
    const srcH = quarter ? img.width : img.height;

    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(1, srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();

    workCanvasRef.current = canvas;
    setWorkImage({
      src: canvas.toDataURL('image/png'),
      width: w,
      height: h,
    });
    setCrop(buildCenteredAspectCrop(w, h, nextLockedRatio));
  };

  // Load source safely (bypass browser non-CORS cache via fresh fetch -> Blob for remote HTTPS URLs)
  useEffect(() => {
    let cancelled = false;
    let createdBlobUrl: string | null = null;

    async function load() {
      setIsLoading(true);
      setLoadError('');
      try {
        let targetSrc = imageSrc;
        if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('blob:')) {
          const bustUrl = `${imageSrc}${imageSrc.includes('?') ? '&' : '?'}_cb=${Date.now()}`;
          const res = await fetch(bustUrl, { mode: 'cors', cache: 'no-store' });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const blob = await res.blob();
          createdBlobUrl = URL.createObjectURL(blob);
          targetSrc = createdBlobUrl;
        }

        const img = new window.Image();
        img.onload = () => {
          if (cancelled) return;
          rawImgRef.current = img;
          setRotationDeg(0);
          setLockedRatio(null);
          rebuildRotatedWorkCanvas(img, 0, null);
          setIsLoading(false);
        };
        img.onerror = () => {
          if (cancelled) return;
          setIsLoading(false);
          setLoadError('Could not open this image. Try uploading a PNG or JPG file directly.');
        };
        img.src = targetSrc;
      } catch {
        if (!cancelled) {
          setIsLoading(false);
          setLoadError('Could not load image for cropping. Please re-upload from your device.');
        }
      }
    }

    load();
    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [imageSrc]);

  const handleSelectPreset = (ratio: number | null) => {
    setLockedRatio(ratio);
    if (workImage) {
      setCrop(buildCenteredAspectCrop(workImage.width, workImage.height, ratio));
    }
  };

  const handleRotate = () => {
    if (!rawImgRef.current) return;
    const nextDeg = (rotationDeg + 90) % 360;
    setRotationDeg(nextDeg);
    rebuildRotatedWorkCanvas(rawImgRef.current, nextDeg, lockedRatio);
  };

  const handleReset = () => {
    if (!rawImgRef.current) return;
    setRotationDeg(0);
    setLockedRatio(null);
    rebuildRotatedWorkCanvas(rawImgRef.current, 0, null);
  };

  const beginDrag = (e: React.PointerEvent, handle: DragHandle) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const onDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const container = containerRef.current;
    if (!drag?.active || !container) return;

    const rect = container.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, rect.height);
    const s = drag.startCrop;
    const minSize = 0.08;

    if (drag.handle === 'move') {
      const nx = Math.max(0, Math.min(1 - s.w, s.x + dx));
      const ny = Math.max(0, Math.min(1 - s.h, s.y + dy));
      setCrop({ ...s, x: nx, y: ny });
      return;
    }

    let left = s.x;
    let right = s.x + s.w;
    let top = s.y;
    let bottom = s.y + s.h;

    if (drag.handle === 'nw' || drag.handle === 'sw') {
      left = Math.max(0, Math.min(right - minSize, s.x + dx));
    }
    if (drag.handle === 'ne' || drag.handle === 'se') {
      right = Math.min(1, Math.max(left + minSize, s.x + s.w + dx));
    }
    if (drag.handle === 'nw' || drag.handle === 'ne') {
      top = Math.max(0, Math.min(bottom - minSize, s.y + dy));
    }
    if (drag.handle === 'sw' || drag.handle === 'se') {
      bottom = Math.min(1, Math.max(top + minSize, s.y + s.h + dy));
    }

    let nw = right - left;
    let nh = bottom - top;

    if (lockedRatio && workImage) {
      const imgRatio = workImage.width / Math.max(1, workImage.height);
      nh = (nw * imgRatio) / lockedRatio;
      if (drag.handle === 'nw' || drag.handle === 'ne') {
        top = bottom - nh;
        if (top < 0) {
          top = 0;
          nh = bottom;
          nw = (nh * lockedRatio) / imgRatio;
          if (drag.handle === 'nw') left = right - nw;
        }
      } else {
        bottom = top + nh;
        if (bottom > 1) {
          nh = 1 - top;
          nw = (nh * lockedRatio) / imgRatio;
          if (drag.handle === 'sw') left = right - nw;
        }
      }
      if (left < 0) left = 0;
      if (left + nw > 1) nw = 1 - left;
      nh = (nw * imgRatio) / lockedRatio;
    }

    setCrop({ x: left, y: top, w: Math.max(minSize, nw), h: Math.max(minSize, nh) });
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragRef.current?.active) return;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleConfirm = () => {
    const srcCanvas = workCanvasRef.current;
    if (!srcCanvas) return;

    const sx = Math.max(0, Math.round(crop.x * srcCanvas.width));
    const sy = Math.max(0, Math.round(crop.y * srcCanvas.height));
    const sw = Math.max(8, Math.min(srcCanvas.width - sx, Math.round(crop.w * srcCanvas.width)));
    const sh = Math.max(8, Math.min(srcCanvas.height - sy, Math.round(crop.h * srcCanvas.height)));

    const maxOut = mode === 'logo' ? 420 : 620;
    const scale = Math.min(1, maxOut / Math.max(sw, sh));
    const outW = Math.max(16, Math.round(sw * scale));
    const outH = Math.max(16, Math.round(sh * scale));

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

    if (cleanPaper) {
      applyPaperCleanup(ctx, outW, outH);
    }

    // Check if image actually has transparent pixels; if opaque, export compact JPEG (~30KB vs 900KB PNG)
    const pixels = ctx.getImageData(0, 0, outW, outH).data;
    let hasTransparency = false;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 250) {
        hasTransparency = true;
        break;
      }
    }

    const dataUrl = hasTransparency
      ? exportCanvas.toDataURL('image/png')
      : exportCanvas.toDataURL('image/jpeg', 0.92);

    onApply(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900">
                {mode === 'logo' ? 'Crop Showroom Logo' : 'Crop Signature'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Drag corners to crop tightly around your {mode === 'logo' ? 'logo' : 'signature'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close cropper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((p) => {
                const active = lockedRatio === p.ratio;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => handleSelectPreset(p.ratio)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRotate}
                disabled={isLoading || !workImage}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                title="Rotate 90 degrees"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={isLoading || !workImage}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                title="Reset crop"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Crop Stage */}
          <div
            className="w-full min-h-[220px] rounded-2xl border border-slate-200 flex items-center justify-center p-4 overflow-hidden"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              backgroundColor: '#ffffff',
            }}
          >
            {isLoading ? (
              <div className="flex flex-col items-center gap-2 text-xs font-semibold text-slate-500 py-10">
                <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                <span>Preparing image...</span>
              </div>
            ) : loadError || !workImage ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 text-center">
                {loadError || 'Failed to load image.'}
              </div>
            ) : (
              <div
                ref={containerRef}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="relative inline-block select-none touch-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={workImage.src}
                  alt="Crop source"
                  draggable={false}
                  className="block max-h-[270px] sm:max-h-[320px] max-w-full w-auto h-auto rounded-lg select-none pointer-events-none"
                />

                {/* 4 Clean Dim Mask Panels (allows corner handles at 0%/100% without clipping) */}
                <div
                  style={{
                    left: 0,
                    top: 0,
                    right: 0,
                    height: `${crop.y * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-slate-950/55"
                />
                <div
                  style={{
                    left: 0,
                    bottom: 0,
                    right: 0,
                    height: `${Math.max(0, 1 - crop.y - crop.h) * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-slate-950/55"
                />
                <div
                  style={{
                    left: 0,
                    top: `${crop.y * 100}%`,
                    width: `${crop.x * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-slate-950/55"
                />
                <div
                  style={{
                    right: 0,
                    top: `${crop.y * 100}%`,
                    width: `${Math.max(0, 1 - crop.x - crop.w) * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  className="pointer-events-none absolute bg-slate-950/55"
                />

                {/* Draggable Crop Box */}
                <div
                  onPointerDown={(e) => beginDrag(e, 'move')}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  className="absolute border-2 border-white cursor-move touch-none"
                >
                  {/* Grid Lines */}
                  <div className="pointer-events-none absolute inset-0">
                    <div className="absolute inset-x-0 top-1/3 border-t border-white/35" />
                    <div className="absolute inset-x-0 top-2/3 border-t border-white/35" />
                    <div className="absolute inset-y-0 left-1/3 border-l border-white/35" />
                    <div className="absolute inset-y-0 left-2/3 border-l border-white/35" />
                  </div>

                  {/* 4 Touch-Friendly Corner Resize Handles */}
                  <button
                    type="button"
                    aria-label="Resize top-left"
                    onPointerDown={(e) => beginDrag(e, 'nw')}
                    className="absolute -top-2.5 -left-2.5 w-6 h-6 flex items-center justify-center cursor-nwse-resize touch-none"
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow" />
                  </button>
                  <button
                    type="button"
                    aria-label="Resize top-right"
                    onPointerDown={(e) => beginDrag(e, 'ne')}
                    className="absolute -top-2.5 -right-2.5 w-6 h-6 flex items-center justify-center cursor-nesw-resize touch-none"
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow" />
                  </button>
                  <button
                    type="button"
                    aria-label="Resize bottom-left"
                    onPointerDown={(e) => beginDrag(e, 'sw')}
                    className="absolute -bottom-2.5 -left-2.5 w-6 h-6 flex items-center justify-center cursor-nesw-resize touch-none"
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow" />
                  </button>
                  <button
                    type="button"
                    aria-label="Resize bottom-right"
                    onPointerDown={(e) => beginDrag(e, 'se')}
                    className="absolute -bottom-2.5 -right-2.5 w-6 h-6 flex items-center justify-center cursor-nwse-resize touch-none"
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-indigo-600 border-2 border-white shadow" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Paper Background Cleanup Toggle */}
          <button
            type="button"
            onClick={() => setCleanPaper((v) => !v)}
            className={`w-full px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${
              cleanPaper
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  cleanPaper
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                {cleanPaper ? <Sparkles className="w-4 h-4" /> : <Eraser className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold">Remove White Paper Background</p>
                <p className="text-[11px] opacity-80 truncate">
                  {mode === 'signature'
                    ? 'Leaves clean transparent ink from paper photos'
                    : 'Best for dark logos snapped on white paper'}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                cleanPaper ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {cleanPaper ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isLoading || !workImage || Boolean(loadError)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply &amp; Save Crop</span>
          </button>
        </div>
      </div>
    </div>
  );
}
