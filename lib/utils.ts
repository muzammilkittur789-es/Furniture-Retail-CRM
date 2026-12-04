import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Computes the timestamp for the most recent 6:00 AM morning boundary.
 * If current time is 11:30 AM on Nov 28, the cutoff is Nov 28 at 6:00 AM.
 * If current time is 04:15 AM on Nov 28, the cutoff is Nov 27 at 6:00 AM.
 */
export function getShowroomMorning6amCutoff(referenceDate: Date = new Date()): number {
  const cutoff = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    6,
    0,
    0,
    0
  );
  if (referenceDate.getTime() < cutoff.getTime()) {
    cutoff.setDate(cutoff.getDate() - 1);
  }
  return cutoff.getTime();
}

/**
 * Determines whether a follow-up lead should appear on the morning follow-up screen.
 * Once a deal is closed, it automatically disappears at 6:00 AM the following morning,
 * leaving only fresh action cards for the sales team every new day.
 */
export function isLeadActiveForMorningShift(
  lead: { status: string; lastUpdated?: string },
  referenceDate: Date = new Date()
): boolean {
  if (lead.status === 'deal_closed' || lead.status === 'lost') {
    const cutoff = getShowroomMorning6amCutoff(referenceDate);
    const updatedTime = lead.lastUpdated ? new Date(lead.lastUpdated).getTime() : 0;
    // Closed (Sold) or Lost (No Deal) before today's 6:00 AM cutoff -> Disappears completely at 6 AM
    return updatedTime >= cutoff;
  }
  return true;
}

/**
 * Extracts a clean 10-digit Indian mobile number, or returns null if absent/placeholder.
 */
export function extractValidIndianPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let clean = raw.replace(/\D/g, '');
  if (clean.startsWith('91') && clean.length === 12) clean = clean.slice(2);
  else if (clean.startsWith('0') && clean.length === 11) clean = clean.slice(1);
  if (/^[6-9]\d{9}$/.test(clean)) return clean;
  return null;
}

/**
 * Detects whether a quote/order record is a direct walk-in showroom sale.
 */
export function isWalkInSaleRecord(record: {
  id?: string;
  customer_whatsapp?: string;
  itemsSummary?: string;
  orderNotes?: string;
}): boolean {
  if (record.id?.startsWith('walkin-')) return true;
  if (record.customer_whatsapp === 'Direct Showroom Sale') return true;
  if (record.itemsSummary?.toLowerCase().includes('direct sale')) return true;
  if (record.itemsSummary?.toLowerCase().includes('walk-in')) return true;
  if (record.orderNotes?.toLowerCase().includes('walk-in')) return true;
  return false;
}

/**
 * Shared server/client financial calculation for quotes & walk-in sales.
 */
export function computeShowroomFinancials(
  subtotal: number,
  discountType: 'percentage' | 'flat',
  discountValue: number,
  advanceDeposit?: number
): {
  subtotal: number;
  discountValue: number;
  discountAmount: number;
  finalPrice: number;
  advanceDeposit: number;
  balanceDue: number;
} {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const safeDiscountVal = Math.max(0, Number(discountValue) || 0);

  let discountAmount = 0;
  if (discountType === 'percentage') {
    const clampedPct = Math.min(100, safeDiscountVal);
    discountAmount = Math.round(safeSubtotal * (clampedPct / 100));
  } else {
    discountAmount = Math.min(safeSubtotal, safeDiscountVal);
  }

  const finalPrice = Math.max(0, safeSubtotal - discountAmount);
  const safeAdvance = advanceDeposit
    ? Math.min(finalPrice, Math.max(0, Number(advanceDeposit) || 0))
    : 0;
  const balanceDue = Math.max(0, finalPrice - safeAdvance);

  return {
    subtotal: safeSubtotal,
    discountValue: safeDiscountVal,
    discountAmount,
    finalPrice,
    advanceDeposit: safeAdvance,
    balanceDue,
  };
}



