'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Check,
  Crop,
  Eraser,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface ImageCropModalProps {
  imageSrc: string;
  mode: 'logo' | 'signature';
  onCancel: () => void;
  onApply: (croppedPngDataUrl: string) => void;
}

const ASPECT_PRESETS: Record<'logo' | 'signature', { label: string; ratio: number }[]> = {
  logo: [
    { label: '1:1 Square', ratio: 1 },
    { label: '16:9 Wide', ratio: 16 / 9 },
    { label: '3:1 Banner', ratio: 3 },
  ],
  signature: [
    { label: '3:1 Signature', ratio: 3 },
    { label: '5:2 Compact', ratio: 2.5 },
    { label: '4:1 Wide', ratio: 4 },
  ],
};

/**
 * Removes light paper backgrounds and enhances dark pen ink while keeping colored logos safe when disabled.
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

    // Neutral light grey / white paper pixel -> fade out cleanly
    if (luma > 165 && chroma < 42) {
      d[i + 3] = 0;
    } else if (luma > 135 && chroma < 35) {
      const fade = Math.max(0, Math.min(1, (165 - luma) / 30));
      d[i + 3] = Math.round(a * fade);
      d[i] = Math.round(r * 0.65);
      d[i + 1] = Math.round(g * 0.65);
      d[i + 2] = Math.round(b * 0.72);
    } else if (luma < 120) {
      // Crisp deep ink boost
      d[i] = Math.max(0, Math.round(r * 0.75));
      d[i + 1] = Math.max(0, Math.round(g * 0.75));
      d[i + 2] = Math.max(0, Math.round(b * 0.82));
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function ImageCropModal({
  imageSrc,
  mode,
  onCancel,
  onApply,
}: ImageCropModalProps) {
  const presets = ASPECT_PRESETS[mode];
  const [aspectRatio, setAspectRatio] = useState<number>(presets[0].ratio);
  const [zoom, setZoom] = useState<number>(1);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cleanPaper, setCleanPaper] = useState<boolean>(mode === 'signature');
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  }>({ active: false, startClientX: 0, startClientY: 0, origX: 0, origY: 0 });

  const canvasWidth = 720;
  const canvasHeight = Math.round(canvasWidth / aspectRatio);

  // Load source image safely
  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    const img = new window.Image();
    if (!imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!cancelled) {
        setLoadedImg(img);
        setZoom(1);
        setRotationDeg(0);
        setOffset({ x: 0, y: 0 });
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setLoadError('Could not load this image for cropping. Try uploading a PNG or JPG file.');
      }
    };
    img.src = imageSrc;
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  const drawScene = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      outW: number,
      outH: number,
      img: HTMLImageElement,
      scaleFactor: number = 1
    ) => {
      ctx.clearRect(0, 0, outW, outH);

      const rad = (rotationDeg * Math.PI) / 180;
      const isQuarterTurn = Math.abs(rotationDeg % 180) === 90;
      const effImgW = isQuarterTurn ? img.height : img.width;
      const effImgH = isQuarterTurn ? img.width : img.height;

      // Base scale fits image nicely inside crop viewport
      const fitScale = Math.min(outW / (effImgW || 1), outH / (effImgH || 1)) * 0.92;
      const totalScale = fitScale * zoom;

      ctx.save();
      ctx.translate(outW / 2 + offset.x * scaleFactor, outH / 2 + offset.y * scaleFactor);
      ctx.rotate(rad);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();

      if (cleanPaper) {
        try {
          applyPaperCleanup(ctx, outW, outH);
        } catch {
          // Ignore tainted canvas if remote image without CORS headers
        }
      }
    },
    [rotationDeg, zoom, offset, cleanPaper]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !loadedImg) return;
    drawScene(ctx, canvasWidth, canvasHeight, loadedImg, 1);
  }, [loadedImg, canvasWidth, canvasHeight, drawScene]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = canvasWidth / Math.max(1, rect.width);
    const dx = (e.clientX - dragRef.current.startClientX) * ratio;
    const dy = (e.clientY - dragRef.current.startClientY) * ratio;
    setOffset({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleReset = () => {
    setZoom(1);
    setRotationDeg(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = () => {
    if (!loadedImg) return;
    const outW = mode === 'logo' ? 480 : 660;
    const outH = Math.max(120, Math.round(outW / aspectRatio));
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    drawScene(ctx, outW, outH, loadedImg, outW / canvasWidth);
    try {
      onApply(exportCanvas.toDataURL('image/png'));
    } catch {
      setLoadError('Browser blocked exporting this external URL. Please re-upload the image file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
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
                {mode === 'logo' ? 'Crop & Frame Showroom Logo' : 'Crop & Clean Signature'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Drag to position, zoom to frame tightly around your {mode === 'logo' ? 'logo' : 'signature'}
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
          {/* Aspect Ratio Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((p) => {
                const active = Math.abs(aspectRatio - p.ratio) < 0.05;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setAspectRatio(p.ratio)}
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
                onClick={() => setRotationDeg((d) => (d + 90) % 360)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                title="Rotate 90 degrees"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                title="Reset framing"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Interactive Checkerboard Crop Frame */}
          {loadError ? (
            <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 text-center">
              {loadError}
            </div>
          ) : (
            <div
              className="relative rounded-2xl border-2 border-indigo-500/70 overflow-hidden shadow-inner mx-auto select-none"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: '#ffffff',
                maxHeight: mode === 'logo' ? '280px' : '240px',
                aspectRatio: `${aspectRatio}`,
              }}
            >
              <canvas
                ref={canvasRef}
                width={canvasWidth}
                height={canvasHeight}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-full touch-none cursor-grab active:cursor-grabbing block"
              />
              {/* Subtle Rule-of-Thirds Frame Guides */}
              <div className="pointer-events-none absolute inset-0 border border-indigo-400/20">
                <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-indigo-400/25" />
                <div className="absolute inset-x-0 top-2/3 border-t border-dashed border-indigo-400/25" />
                <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-indigo-400/25" />
                <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-indigo-400/25" />
              </div>
            </div>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center gap-3 px-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={0.4}
              max={4}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-indigo-600 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono font-bold text-slate-600 w-11 text-right">
              {Math.round(zoom * 100)}%
            </span>
          </div>

          {/* Paper Background Removal Toggle (Auto-on for Signature photos!) */}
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
                  cleanPaper ? 'bg-emerald-600 text-white' : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                {cleanPaper ? <Sparkles className="w-4 h-4" /> : <Eraser className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold">Remove White Paper Background</p>
                <p className="text-[11px] opacity-80 truncate">
                  {mode === 'signature'
                    ? 'Makes handwritten paper signatures clean transparent ink'
                    : 'Best for black/dark logos photographed on white paper'}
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
            disabled={!loadedImg || Boolean(loadError)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply Crop</span>
          </button>
        </div>
      </div>
    </div>
  );
}
