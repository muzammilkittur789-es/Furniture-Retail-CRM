'use server';

import { revalidatePath } from 'next/cache';
import {
  dbGetAllShowrooms,
  dbCreateTrialShowroom,
  dbUpdateShowroomSubscription,
  dbTestSupabaseHealth,
} from '@/lib/store/db';
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  getScopedRateLimitKey,
} from '@/lib/security/rate-limit';
import {
  setSuperAdminSessionCookie,
  clearSuperAdminSessionCookie,
  assertServerSuperAdminSession,
} from '@/lib/security/session';
import { ShowroomConfig, SubscriptionStatus } from '@/lib/types/database';

function safeRevalidate(path: string) {
  try {
    revalidatePath(path);
  } catch {}
}

export async function verifySuperAdminPinAction(pin: string): Promise<{
  success: boolean;
  error?: string;
}> {
  const rateKey = await getScopedRateLimitKey('super_admin_portal');
  const rateCheck = checkRateLimit(rateKey);
  if (!rateCheck.allowed) {
    return {
      success: false,
      error: `Locked after failed attempts. Retry in ${rateCheck.retryAfterSeconds}s.`,
    };
  }

  const expectedPin = (process.env.SUPER_ADMIN_PIN || '7860').trim();
  if (pin.trim() === expectedPin) {
    resetRateLimit(rateKey);
    await setSuperAdminSessionCookie();
    return { success: true };
  }

  const fail = recordFailedAttempt(rateKey);
  if (fail.isLocked) {
    return {
      success: false,
      error: `Too many invalid attempts. Locked for ${fail.retryAfterSeconds}s.`,
    };
  }

  return { success: false, error: 'Incorrect Master PIN.' };
}

export async function logoutSuperAdminAction(): Promise<{ success: boolean }> {
  await clearSuperAdminSessionCookie();
  return { success: true };
}

export async function fetchSuperAdminOverviewAction(): Promise<{
  showrooms: ShowroomConfig[];
  health: Awaited<ReturnType<typeof dbTestSupabaseHealth>>;
  error?: string;
}> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return {
      showrooms: [],
      health: { envConfigured: false, tablesReady: false, showroomCount: 0 },
      error: auth.error,
    };
  }
  const [showrooms, health] = await Promise.all([
    dbGetAllShowrooms(),
    dbTestSupabaseHealth(),
  ]);
  return { showrooms, health };
}

export async function createTrialShowroomAction(input: {
  name: string;
  slug: string;
  ownerName: string;
  phone: string;
  ownerPin: string;
  trialDays: number;
  address?: string;
  seedStarterCatalog?: boolean;
}): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }
  const res = await dbCreateTrialShowroom({
    name: input.name,
    slug: input.slug,
    owner_name: input.ownerName,
    phone: input.phone,
    whatsapp_number: input.phone,
    owner_pin: input.ownerPin || '1234',
    trial_days: input.trialDays || 14,
    address: input.address,
    seedStarterCatalog: input.seedStarterCatalog ?? true,
  });

  if (res.success) {
    safeRevalidate('/super-admin');
  }
  return res;
}

export async function updateShowroomStatusAction(
  showroomId: string,
  actionType: 'activate_30d' | 'activate_365d' | 'extend_trial_14d' | 'pause'
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }
  const now = Date.now();
  let status: SubscriptionStatus = 'active';
  let trialEndsAt: string | null = null;
  let planEndsAt: string | null = null;
  let planName = 'Paid Monthly Plan';

  if (actionType === 'activate_30d') {
    status = 'active';
    planEndsAt = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
    planName = 'Pro Monthly (30 Days)';
  } else if (actionType === 'activate_365d') {
    status = 'active';
    planEndsAt = new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString();
    planName = 'Pro Yearly (1 Year)';
  } else if (actionType === 'extend_trial_14d') {
    status = 'trial';
    trialEndsAt = new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString();
    planName = '14-Day Free Trial';
  } else if (actionType === 'pause') {
    status = 'paused';
    planName = 'Paused';
  }

  const res = await dbUpdateShowroomSubscription(showroomId, {
    subscription_status: status,
    trial_ends_at: trialEndsAt,
    plan_ends_at: planEndsAt,
    plan_name: planName,
  });

  if (res.success) {
    safeRevalidate('/super-admin');
    safeRevalidate('/');
  }
  return res;
}
