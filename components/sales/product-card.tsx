'use client';

import React from 'react';
import Image from 'next/image';
import { Product } from '@/lib/types/database';
import { formatINR } from '@/lib/utils';
import { Check, Plus, Ruler, Sparkles, Lock, ShoppingBag } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  isSelected: boolean;
  priority?: boolean;
  onToggle: (product: Product) => void;
  onDirectSold?: (product: Product) => void;
}

// Color Theory: Dynamic soft pastel tags for category clarity
function getCategoryBadge(name: string, material: string) {
  const lowerName = name.toLowerCase();
  if (lowerName.includes('sofa') || lowerName.includes('sectional') || lowerName.includes('chair')) {
    return {
      label: 'Living Room',
      className: 'bg-blue-50 text-indigo-700 border-indigo-200/80',
    };
  }
  if (lowerName.includes('table') || lowerName.includes('dining')) {
    return {
      label: 'Dining Room',
      className: 'bg-sky-50 text-sky-700 border-sky-200/80',
    };
  }
  if (lowerName.includes('bed')) {
    return {
      label: 'Bedroom',
      className: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    };
  }
  return {
    label: 'Furniture',
    className: 'bg-amber-50 text-amber-700 border-amber-200/80',
  };
}

export function ProductCard({ product, isSelected, priority = false, onToggle, onDirectSold }: ProductCardProps) {
  const badge = getCategoryBadge(product.name, product.material);
  const isSold = product.is_active === false || (product.stock_quantity !== undefined && product.stock_quantity <= 0);
  const stockCount = product.stock_quantity !== undefined ? product.stock_quantity : 1;

  return (
    <div
      onClick={() => {
        if (!isSold) onToggle(product);
      }}
      className={`group relative flex flex-col justify-between bg-white rounded-3xl border transition-all duration-300 overflow-hidden ${
        isSold
          ? 'border-slate-200 bg-slate-50/60 shadow-xs cursor-not-allowed opacity-80'
          : isSelected
          ? 'border-indigo-500 ring-2 ring-indigo-500/25 shadow-lg shadow-indigo-500/10 -translate-y-1 cursor-pointer'
          : 'border-slate-200/80 hover:border-indigo-300 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)] hover:shadow-xl hover:-translate-y-1 cursor-pointer'
      }`}
    >
      {/* Top Image Showcase - Slightly reduced image height for floor compactness */}
      <div className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden">
        <Image
          src={product.image_url}
          alt={product.name}
          fill
          sizes="(max-width: 640px) 92vw, (max-width: 1280px) 46vw, 31vw"
          className={`object-cover transition-transform duration-700 ease-out ${
            isSold ? 'grayscale-[0.5] opacity-75' : 'group-hover:scale-105'
          }`}
          priority={priority}
        />

        {/* Soft Vignette Gradient */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/40 via-transparent to-transparent opacity-60" />

        {/* Dynamic Category Pastel Pill & Live Stock Indicator */}
        <div className="absolute top-3.5 left-3.5 flex flex-col gap-1.5 items-start">
          {isSold ? (
            <span className="px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold tracking-wide shadow-sm flex items-center gap-1">
              <span>🏷️ Sold Out</span>
            </span>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-3 py-1 rounded-full border text-[11px] font-semibold tracking-wide shadow-xs backdrop-blur-sm ${badge.className}`}
              >
                {badge.label}
              </span>
              {stockCount > 1 ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold tracking-wide shadow-sm flex items-center gap-1">
                  <span>{stockCount} in Stock</span>
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold tracking-wide shadow-sm flex items-center gap-1">
                  <span>Only 1 Left</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Selection Status Pin */}
        <div className="absolute top-3.5 right-3.5">
          {isSold ? (
            <div className="px-2.5 py-1 rounded-xl bg-slate-800 text-white text-[10px] font-bold shadow-md ring-2 ring-white">
              Sold Out
            </div>
          ) : (
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 shadow-md ${
                isSelected
                  ? 'bg-indigo-600 text-white ring-2 ring-white scale-105'
                  : 'bg-white/95 backdrop-blur-md text-slate-400 border border-slate-200 group-hover:text-indigo-600 group-hover:border-indigo-200 group-hover:scale-105'
              }`}
            >
              {isSelected ? (
                <Check className="w-5 h-5 stroke-[2.5]" />
              ) : (
                <Plus className="w-5 h-5 stroke-[2]" />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Product Information - Full Original Font Sizing & Spacing */}
      <div className="p-5 sm:p-6 flex flex-col flex-1 justify-between bg-white">
        <div>
          {product.category && (
            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded-md inline-block mb-1.5 w-fit whitespace-nowrap">
              {product.category}
            </span>
          )}

          <h3
            className={`font-display text-lg sm:text-xl font-bold leading-snug line-clamp-1 mb-2 transition-colors ${
              isSold
                ? 'text-slate-500'
                : 'text-slate-900 group-hover:text-indigo-600'
            }`}
          >
            {product.name}
          </h3>

          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-2xl font-display font-extrabold text-slate-900 tracking-tight">
              {formatINR(Number(product.price))}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md">
              Tax Included
            </span>
          </div>

          {/* Sold Out Notice */}
          {isSold && (
            <div className="mb-3 p-2.5 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-700 font-bold flex items-center gap-2">
              <span>🏷️ All units sold out.</span>
            </div>
          )}

          <div className="space-y-2 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px]">
                Material:
              </span>
              <span className="line-clamp-1 text-slate-600 font-medium">
                {product.material}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Ruler className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="line-clamp-1 font-mono text-[11px] text-slate-500">
                {product.dimensions}
              </span>
            </div>
            {product.more_info && (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700 uppercase tracking-wider text-[10px]">
                  Spec:
                </span>
                <span className="line-clamp-1 text-slate-700 font-semibold bg-slate-100 px-2 py-0.5 rounded text-[11px] border border-slate-200">
                  {product.more_info}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Action Button Touch Targets */}
        <div className="mt-5 sm:mt-6 pt-2 space-y-2">
          {isSold ? (
            <div className="w-full py-3.5 px-4 rounded-2xl font-bold text-xs bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center gap-2 select-none shadow-2xs">
              <span>🏷️ Sold Out</span>
            </div>
          ) : (
            <>
              {/* Button 1: Add to Quote Cart */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(product);
                }}
                className={`w-full py-3 px-4 rounded-2xl font-semibold text-xs sm:text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] ${
                  isSelected
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/25 shadow-md'
                    : 'bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-slate-800 border border-slate-200/90'
                }`}
              >
                {isSelected ? (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>Added to Quote</span>
                  </>
                ) : (
                  <span>+ Add to Quote</span>
                )}
              </button>

              {/* Button 2: Walk-In Sale (-1 Stock) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDirectSold?.(product);
                }}
                className="w-full py-2.5 px-3 rounded-xl font-bold text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98]"
                title="Record Walk-In Sale & deduct 1 from stock"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
                <span>Walk-In Sale (-1 Stock)</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
