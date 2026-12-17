import { ShowroomConfig } from '@/lib/types/database';

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Converts a UTC epoch millisecond timestamp into the integer day index
 * in Indian Standard Time (UTC+05:30).
 *
 * Using IST calendar days ensures every subscription countdown decrements
 * cleanly by -1 day at 12:00 AM IST rather than remaining stuck on the same
 * day number for up to 23h59m after activation.
 */
export function getIstDayIndex(timestampMs: number): number {
  return Math.floor((timestampMs + IST_OFFSET_MS) / DAY_MS);
}

/**
 * Evaluates remaining subscription time against `endIso` at `nowMs`.
 */
export function evaluateExpiryCountdown(
  endIso: string | null | undefined,
  nowMs: number = Date.now()
): {
  isExpired: boolean;
  daysLeft: number | null;
  msLeft: number | null;
} {
  if (!endIso) {
    return { isExpired: false, daysLeft: null, msLeft: null };
  }

  const endMs = new Date(endIso).getTime();
  if (Number.isNaN(endMs)) {
    return { isExpired: false, daysLeft: null, msLeft: null };
  }

  const msLeft = endMs - nowMs;
  if (msLeft <= 0) {
    return { isExpired: true, daysLeft: 0, msLeft };
  }

  const calDiff = getIstDayIndex(endMs) - getIstDayIndex(nowMs);
  return {
    isExpired: false,
    daysLeft: Math.max(0, calDiff),
    msLeft,
  };
}

/**
 * Computes the live remaining days (IST calendar days) for a showroom's
 * active paid plan or trial. Returns `undefined` for unlimited/unbounded plans.
 */
export function getShowroomDaysRemaining(
  showroom?: ShowroomConfig | null,
  nowMs: number = Date.now()
): number | undefined {
  if (!showroom) return undefined;
  if (showroom.subscription_status === 'paused') return 0;

  const endIso =
    showroom.subscription_status === 'active'
      ? showroom.plan_ends_at
      : showroom.subscription_status === 'trial'
      ? showroom.trial_ends_at
      : null;

  if (!endIso) return undefined;
  const countdown = evaluateExpiryCountdown(endIso, nowMs);
  return countdown.daysLeft ?? undefined;
}
