'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Crop,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Check,
  X,
  Maximize2,
  Sparkles,
  Grid,
} from 'lucide-react';

interface ImageCropModalProps {
  isOpen: boolean;
  imageSrc: string;
  onCropComplete: (croppedDataUrl: string) => void;
  onCancel: () => void;
  title?: string;
  aspectRatioPreset?: number; // e.g., 16/10 = 1.6
}

type AspectRatioOption = {
  label: string;
  value: number; // width / height
};

const ASPECT_RATIOS: AspectRatioOption[] = [
  { label: '16:10 Showroom', value: 1.6 },
  { label: '4:3 Standard', value: 4 / 3 },
  { label: '1:1 Square', value: 1.0 },
  { label: '3:2 Classic', value: 1.5 },
];

export function ImageCropModal({
  isOpen,
  imageSrc,
  onCropComplete,
  onCancel,
  title = 'Crop Furniture Photograph',
  aspectRatioPreset = 1.6,
}: ImageCropModalProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // in degrees: 0, 90, 180, 270
  const [aspectRatio, setAspectRatio] = useState(aspectRatioPreset);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);

  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  // Reset state when new image opens
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setRotation(0);
      setPanOffset({ x: 0, y: 0 });
      setAspectRatio(aspectRatioPreset);
      setShowGrid(true);
    }
  }, [isOpen, imageSrc, aspectRatioPreset]);

  // Touch and Mouse Drag handlers
  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    setPanOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {}
  };

  // Zoom controls
  const handleZoomChange = (newZoom: number) => {
    const clamped = Math.max(1, Math.min(3.5, Number(newZoom)));
    setZoom(clamped);
  };

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  // Final Crop Generation using HTML5 Canvas
  const handleApplyCrop = useCallback(() => {
    const img = imgRef.current;
    const container = containerRef.current;
    if (!img || !container) return;

    const cropBox = container.getBoundingClientRect();
    if (cropBox.width === 0 || cropBox.height === 0) return;

    const canvas = document.createElement('canvas');
    const targetWidth = 1200;
    const targetHeight = Math.round(targetWidth / aspectRatio);

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    // Save context for transform
    ctx.save();
    ctx.translate(targetWidth / 2, targetHeight / 2);
    ctx.rotate((rotation * Math.PI) / 180);

    // Natural dimensions
    const isSideways = rotation === 90 || rotation === 270;
    const naturalW = isSideways ? img.naturalHeight : img.naturalWidth;
    const naturalH = isSideways ? img.naturalWidth : img.naturalHeight;

    // Scale ratio from container viewport to canvas
    const scaleFactor = targetWidth / cropBox.width;

    // Container displayed image size
    const baseFitScale = Math.max(cropBox.width / naturalW, cropBox.height / naturalH);
    const displayedW = naturalW * baseFitScale * zoom;
    const displayedH = naturalH * baseFitScale * zoom;

    const drawW = displayedW * scaleFactor;
    const drawH = displayedH * scaleFactor;
    const drawX = (panOffset.x * scaleFactor) - (drawW / 2);
    const drawY = (panOffset.y * scaleFactor) - (drawH / 2);

    // Draw the image
    const sourceW = isSideways ? img.naturalHeight : img.naturalWidth;
    const sourceH = isSideways ? img.naturalWidth : img.naturalHeight;

    ctx.drawImage(
      img,
      -drawW / 2 + (panOffset.x * scaleFactor),
      -drawH / 2 + (panOffset.y * scaleFactor),
      drawW,
      drawH
    );

    ctx.restore();

    const outputDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    onCropComplete(outputDataUrl);
  }, [aspectRatio, panOffset, rotation, zoom, onCropComplete]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-3 sm:p-6 animate-in fade-in duration-200 select-none">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between bg-slate-900/95 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-600/30 text-indigo-400 flex items-center justify-center border border-indigo-500/30">
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-white">
                {title}
              </h3>
              <p className="text-[11px] text-slate-400 font-normal">
                Drag to center • Use 3×3 grid to compose luxury showroom framing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Aspect Ratio Selector Pills */}
        <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1 hidden sm:inline">
              Aspect:
            </span>
            {ASPECT_RATIOS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setAspectRatio(opt.value)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  aspectRatio === opt.value
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-800/70 hover:bg-slate-800 text-slate-300 border border-slate-700/60'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`p-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 shrink-0 ${
              showGrid
                ? 'bg-indigo-950 text-indigo-300 border border-indigo-700/60'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
            title="Toggle Rule-of-Thirds Grid Overlay"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="text-[10px] hidden sm:inline">Grid</span>
          </button>
        </div>

        {/* Main Crop Viewport with Appearing 3x3 Grid Overlay */}
        <div className="p-4 sm:p-6 bg-slate-950 flex items-center justify-center overflow-hidden flex-1 min-h-[280px] sm:min-h-[340px]">
          <div
            ref={containerRef}
            style={{
              aspectRatio: `${aspectRatio}`,
              maxHeight: '44vh',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative w-full max-w-lg rounded-2xl overflow-hidden border-2 border-indigo-500 shadow-2xl bg-black cursor-grab active:cursor-grabbing touch-none select-none flex items-center justify-center"
          >
            {/* The Image being transformed */}
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              style={{
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                transition: isDragging ? 'none' : 'transform 0.15s ease-out',
                maxWidth: 'none',
                maxHeight: 'none',
              }}
              className="pointer-events-none object-contain w-full h-full"
            />

            {/* Appearing 3x3 Rule-of-Thirds Grid Overlay */}
            {showGrid && (
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 z-10 transition-opacity duration-200">
                {/* Horizontal & Vertical grid divider lines */}
                <div className="border-r border-b border-white/40 shadow-xs" />
                <div className="border-r border-b border-white/40 shadow-xs" />
                <div className="border-b border-white/40 shadow-xs" />

                <div className="border-r border-b border-white/40 shadow-xs" />
                <div className="border-r border-b border-white/40 shadow-xs" />
                <div className="border-b border-white/40 shadow-xs" />

                <div className="border-r border-white/40 shadow-xs" />
                <div className="border-r border-white/40 shadow-xs" />
                <div className="" />

                {/* 4 Corner Crop Guides */}
                <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-amber-400 pointer-events-none" />
                <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-amber-400 pointer-events-none" />
                <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-amber-400 pointer-events-none" />
                <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-amber-400 pointer-events-none" />
              </div>
            )}

            {/* Instruction Badge */}
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-slate-900/80 backdrop-blur-md px-3 py-1 rounded-full text-[10px] text-slate-300 font-semibold border border-white/10 pointer-events-none flex items-center gap-1.5 shadow-sm">
              <Maximize2 className="w-3 h-3 text-indigo-400" />
              <span>Drag photo to reposition inside grid</span>
            </div>
          </div>
        </div>

        {/* Interactive Controls Bar: Zoom Slider + Rotate 90° */}
        <div className="px-5 py-3.5 bg-slate-900 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-4">
            {/* Zoom Slider */}
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.2)}
                disabled={zoom <= 1}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white disabled:opacity-40 transition"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <input
                type="range"
                min="1"
                max="3.5"
                step="0.05"
                value={zoom}
                onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none"
              />

              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.2)}
                disabled={zoom >= 3.5}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white disabled:opacity-40 transition"
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              <span className="text-[11px] font-mono text-slate-400 w-10 text-right">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            {/* Rotate Button */}
            <button
              type="button"
              onClick={handleRotate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition shrink-0"
              title="Rotate 90 degrees clockwise"
            >
              <RotateCw className="w-3.5 h-3.5 text-indigo-400" />
              <span>Rotate 90°</span>
            </button>
          </div>

          {/* Action Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleApplyCrop}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-bold transition shadow-md shadow-indigo-600/30"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Crop &amp; Apply Photo</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
