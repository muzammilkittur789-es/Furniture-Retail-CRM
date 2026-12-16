'use server';

import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import {
  dbGetAllShowrooms,
  dbGetShowroomById,
  dbCreateTrialShowroom,
  dbUpdateShowroomSubscription,
  dbUpdateShowroomSlug,
  dbDeleteShowroomWorkspace,
  dbTestSupabaseHealth,
  resolveShowroomPlanUpdate,
  SHOWROOM_COOKIE_NAME,
  type PlanActionType,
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

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function verifySuperAdminPinAction(
  pin: string,
  gateKey?: string
): Promise<{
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

  const requiredGateKey = (process.env.SUPER_ADMIN_ACCESS_KEY || '').trim();
  if (requiredGateKey) {
    if (!gateKey || !safeEquals(gateKey.trim(), requiredGateKey)) {
      const fail = recordFailedAttempt(rateKey);
      return {
        success: false,
        error: fail.isLocked
          ? `Too many invalid attempts. Locked for ${fail.retryAfterSeconds}s.`
          : 'Unauthorized access key.',
      };
    }
  }

  const configuredPin = (process.env.SUPER_ADMIN_PIN || '').trim();
  const expectedPin =
    configuredPin || (process.env.NODE_ENV === 'production' ? '' : '7860');

  if (!expectedPin) {
    return {
      success: false,
      error: 'SUPER_ADMIN_PIN is not configured in Vercel Environment Variables.',
    };
  }

  if (safeEquals(pin.trim(), expectedPin)) {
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

export type { PlanActionType };

export async function createTrialShowroomAction(input: {
  name: string;
  slug: string;
  ownerName: string;
  phone: string;
  ownerPin: string;
  trialDays: number;
  planType?: Exclude<PlanActionType, 'pause' | 'resume' | 'extend_trial_15d'>;
  customIsTrial?: boolean;
  address?: string;
  encryptedVaultKey?: string | null;
  vaultSalt?: string | null;
  seedStarterCatalog?: boolean;
}): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  let status: SubscriptionStatus = 'trial';
  let durationDays = input.trialDays || 15;
  let planName: string | undefined;

  if (input.planType === 'trial_7d') {
    status = 'trial';
    durationDays = 7;
    planName = '7-Day Free Trial';
  } else if (input.planType === 'trial_15d') {
    status = 'trial';
    durationDays = 15;
    planName = '15-Day Free Trial';
  } else if (input.planType === 'activate_30d') {
    status = 'active';
    durationDays = 30;
    planName = '1 Month Plan (30 Days)';
  } else if (input.planType === 'activate_90d') {
    status = 'active';
    durationDays = 90;
    planName = '3 Months Plan (90 Days)';
  } else if (input.planType === 'activate_180d') {
    status = 'active';
    durationDays = 180;
    planName = '6 Months Plan (180 Days)';
  } else if (input.planType === 'activate_365d') {
    status = 'active';
    durationDays = 365;
    planName = '1 Year Plan (365 Days)';
  } else if (input.planType === 'custom') {
    const rawDays = Number(input.trialDays);
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 3650) {
      return { success: false, error: 'Custom plan days must be between 1 and 3650.' };
    }
    durationDays = Math.floor(rawDays);
    status = input.customIsTrial ? 'trial' : 'active';
    const dayWord = durationDays === 1 ? 'Day' : 'Days';
    planName = input.customIsTrial
      ? `Custom Trial (${durationDays} ${dayWord})`
      : `Custom Plan (${durationDays} ${dayWord})`;
  }

  const res = await dbCreateTrialShowroom({
    name: input.name,
    slug: input.slug,
    owner_name: input.ownerName,
    phone: input.phone,
    whatsapp_number: input.phone,
    owner_pin: input.ownerPin || '1234',
    trial_days: durationDays,
    subscription_status: status,
    plan_name: planName,
    address: input.address,
    encrypted_vault_key: input.encryptedVaultKey ?? null,
    vault_salt: input.vaultSalt ?? null,
    seedStarterCatalog: input.seedStarterCatalog ?? true,
  });

  if (res.success) {
    safeRevalidate('/super-admin');
  }
  return res;
}

export async function updateShowroomStatusAction(
  showroomId: string,
  actionType: PlanActionType,
  customOptions?: { days: number; isTrial?: boolean }
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  if (actionType === 'custom') {
    const rawDays = Number(customOptions?.days);
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 3650) {
      return { success: false, error: 'Custom plan days must be between 1 and 3650.' };
    }
  }

  if (
    actionType === 'pause' &&
    (showroomId === 'alishan-showroom-001' || showroomId === 'alishan')
  ) {
    return { success: false, error: 'Primary showcase workspace cannot be paused.' };
  }
  const needsExisting = actionType === 'pause' || actionType === 'resume';
  const existing = needsExisting ? await dbGetShowroomById(showroomId) : null;
  if (actionType === 'resume' && !existing) {
    return { success: false, error: 'Showroom not found.' };
  }

  const updates = resolveShowroomPlanUpdate(actionType, existing, Date.now(), customOptions);
  const res = await dbUpdateShowroomSubscription(showroomId, updates);

  if (res.success) {
    safeRevalidate('/super-admin');
    safeRevalidate('/');
  }
  return res;
}

export async function regenerateShowroomSlugAction(
  showroomId: string
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const target = await dbGetShowroomById(showroomId);
  if (!target || target.id !== showroomId) {
    return { success: false, error: 'Showroom not found.' };
  }

  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const randBytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < randBytes.length; i++) {
    suffix += chars[randBytes[i] % chars.length];
  }

  // Strip any previous 6-char random suffix before appending a fresh secret code
  const strippedBase = target.slug
    .replace(/-[a-z0-9]{6}$/, '')
    .slice(0, 22)
    .replace(/-+$/, '');
  const nextSlug = `${strippedBase || 'showroom'}-${suffix}`;

  const res = await dbUpdateShowroomSlug(showroomId, nextSlug);
  if (res.success && res.showroom) {
    // Update caller workspace cookie if it pointed to the old slug
    try {
      const { cookies } = require('next/headers');
      const cookieStore = await cookies();
      if (cookieStore.get(SHOWROOM_COOKIE_NAME)?.value === target.slug) {
        cookieStore.set(SHOWROOM_COOKIE_NAME, res.showroom.slug, {
          path: '/',
          maxAge: 60 * 60 * 24 * 365,
          sameSite: 'lax',
        });
      }
    } catch {}

    // Revalidate every route referencing the showroom URL across portals
    const pathsToRefresh = [
      '/super-admin',
      `/s/${target.slug}`,
      `/s/${res.showroom.slug}`,
      '/',
      '/sales',
      '/admin',
      '/admin/products',
      '/admin/staff',
      '/admin/branding',
      '/admin/analytics',
    ];
    pathsToRefresh.forEach((p) => safeRevalidate(p));
    try {
      revalidatePath('/quote/[id]', 'page');
    } catch {}
  }
  return res;
}

export async function deleteShowroomAction(
  showroomId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await assertServerSuperAdminSession();
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const res = await dbDeleteShowroomWorkspace(showroomId);
  if (res.success) {
    safeRevalidate('/super-admin');
  }
  return res;
}
