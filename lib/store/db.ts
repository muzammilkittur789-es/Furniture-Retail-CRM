import * as React from 'react';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/server';
import {
  ShowroomConfig,
  SubscriptionStatus,
  StaffMember,
  StaffRole,
  Product,
  QuoteStatus,
  FollowUpLead,
  FollowUpStatus,
  DiscountType,
  StaffSession,
} from '@/lib/types/database';
import * as localStore from '@/lib/store/showroom-store';
import {
  hashPin,
  isHashedPin,
  verifyPinAgainstStored,
  verifyPinAgainstStoredAsync,
} from '@/lib/security/pin';
import { encryptShowroomPii, decryptShowroomPii } from '@/lib/security/server-vault';
import { evaluateExpiryCountdown } from '@/lib/subscription/dates';

export const SHOWROOM_COOKIE_NAME = 'showroom_workspace_slug';
export const DEFAULT_SHOWROOM_SLUG = 'alishan';
export const DEFAULT_SHOWROOM_ID = localStore.DEFAULT_ALISHAN_SHOWROOM_ID;

export interface ShowroomAccessCheck {
  showroom: ShowroomConfig;
  isAllowed: boolean;
  reason?: 'trial_expired' | 'plan_expired' | 'paused';
  daysRemaining?: number;
  isExpiringSoon?: boolean;
}

/**
 * Safely reads the active showroom slug from request cookies (defaults to 'alishan').
 */
export async function getActiveShowroomSlug(explicitSlug?: string): Promise<string> {
  if (explicitSlug && explicitSlug.trim()) {
    return explicitSlug.trim().toLowerCase();
  }
  try {
    // Dynamic import avoids breaking standalone test scripts outside Next.js HTTP context
    const { cookies } = require('next/headers');
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(SHOWROOM_COOKIE_NAME)?.value;
    if (cookieVal && typeof cookieVal === 'string' && cookieVal.trim()) {
      return cookieVal.trim().toLowerCase();
    }
  } catch {
    // Running outside Next.js request lifecycle
  }
  return DEFAULT_SHOWROOM_SLUG;
}

/**
 * Checks whether a showroom's trial or paid plan is currently active.
 */
export function evaluateShowroomAccess(
  showroom: ShowroomConfig,
  nowMs: number = Date.now()
): ShowroomAccessCheck {
  if (showroom.subscription_status === 'paused') {
    return { showroom, isAllowed: false, reason: 'paused', daysRemaining: 0 };
  }

  if (showroom.subscription_status === 'trial' && showroom.trial_ends_at) {
    const countdown = evaluateExpiryCountdown(showroom.trial_ends_at, nowMs);
    if (countdown.daysLeft !== null) {
      if (countdown.isExpired) {
        return { showroom, isAllowed: false, reason: 'trial_expired', daysRemaining: 0 };
      }
      return {
        showroom,
        isAllowed: true,
        daysRemaining: countdown.daysLeft,
        isExpiringSoon: countdown.daysLeft <= 3,
      };
    }
  }

  if (showroom.subscription_status === 'active' && showroom.plan_ends_at) {
    const countdown = evaluateExpiryCountdown(showroom.plan_ends_at, nowMs);
    if (countdown.daysLeft !== null) {
      if (countdown.isExpired) {
        return { showroom, isAllowed: false, reason: 'plan_expired', daysRemaining: 0 };
      }
      return {
        showroom,
        isAllowed: true,
        daysRemaining: countdown.daysLeft,
        isExpiringSoon: countdown.daysLeft <= 3,
      };
    }
  }

  return { showroom, isAllowed: true };
}

/* =====================================================================
 * SUPABASE STORAGE PHOTO UPLOAD (Replaces heavy base64 DB strings)
 * ===================================================================== */

export async function uploadProductImageIfNeeded(
  imageUrl: string | undefined,
  showroomId: string
): Promise<string> {
  const fallback =
    'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
  if (!imageUrl || !imageUrl.trim()) return fallback;

  const trimmed = imageUrl.trim();
  if (!trimmed.startsWith('data:image/') || !isSupabaseConfigured()) {
    return trimmed;
  }

  try {
    const match = trimmed.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) return trimmed;

    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');
    const fileName = `${showroomId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const supabase = createServerClient();
    const { error } = await supabase.storage
      .from('furniture-images')
      .upload(fileName, buffer, {
        contentType: `image/${match[1]}`,
        upsert: true,
      });

    if (error) {
      console.warn('Supabase Storage upload warning (falling back to inline image):', error.message);
      return trimmed;
    }

    const { data: publicUrlData } = supabase.storage
      .from('furniture-images')
      .getPublicUrl(fileName);

    return publicUrlData?.publicUrl || trimmed;
  } catch (err) {
    console.warn('Error uploading image to Supabase Storage:', err);
    return trimmed;
  }
}

export async function uploadBrandingAssetIfNeeded(
  dataUrlOrUrl: string | null | undefined,
  showroomId: string,
  kind: 'logo' | 'signature'
): Promise<string | null> {
  if (!dataUrlOrUrl || !dataUrlOrUrl.trim()) return null;
  const trimmed = dataUrlOrUrl.trim();
  if (!trimmed.startsWith('data:image/') || !isSupabaseConfigured()) {
    return trimmed;
  }

  try {
    const match = trimmed.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) return trimmed;

    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    const fileName = `${showroomId}/branding/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;

    const supabase = createServerClient();
    const { error } = await supabase.storage
      .from('furniture-images')
      .upload(fileName, buffer, {
        contentType: `image/${match[1]}`,
        upsert: true,
      });

    if (error) {
      console.warn(`Supabase Storage ${kind} upload warning (falling back inline):`, error.message);
      return trimmed;
    }

    const { data: publicUrlData } = supabase.storage
      .from('furniture-images')
      .getPublicUrl(fileName);

    return publicUrlData?.publicUrl || trimmed;
  } catch (err) {
    console.warn(`Error uploading branding ${kind}:`, err);
    return trimmed;
  }
}

/* =====================================================================
 * SHOWROOMS (MULTI-TENANT WORKSPACES & SUBSCRIPTIONS)
 * ===================================================================== */

// Next.js RSC runtime exports React.cache for per-request deduplication; CLI/tsx scripts fall back to direct execution.
const reactCacheMaybe = (React as unknown as { cache?: <T extends (...args: never[]) => unknown>(fn: T) => T }).cache;
const perRequestCache = <T extends (...args: any[]) => any>(fn: T): T =>
  typeof reactCacheMaybe === 'function' ? reactCacheMaybe(fn as any) as T : fn;

const fetchShowroomByTargetSlug = perRequestCache(async (targetSlug: string, explicitSlugProvided: boolean): Promise<ShowroomConfig> => {
  const exactLocal = localStore
    .getAllShowroomsFromStore()
    .find((s) => s.slug.toLowerCase() === targetSlug);

  if (!isSupabaseConfigured()) {
    if (exactLocal) return exactLocal;
    return (
      localStore.getShowroomByIdFromStore(DEFAULT_SHOWROOM_ID) ||
      localStore.getShowroomBySlugFromStore(DEFAULT_SHOWROOM_SLUG)!
    );
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .select('*')
      .eq('slug', targetSlug)
      .maybeSingle();

    if (!error && data) {
      return data as ShowroomConfig;
    }

    // Never jump into another showroom from session cookies or fallback IDs when a slug is explicit
    if (!explicitSlugProvided) {
      const { data: fallbackRow } = await supabase
        .from('showrooms')
        .select('*')
        .eq('id', DEFAULT_SHOWROOM_ID)
        .maybeSingle();
      if (fallbackRow) return fallbackRow as ShowroomConfig;
    }
  } catch (err) {
    console.warn('Supabase dbGetShowroomBySlug error:', err);
  }

  if (exactLocal) return exactLocal;
  if (explicitSlugProvided) {
    throw new Error(`Showroom not found for slug "${targetSlug}".`);
  }
  return (
    localStore.getShowroomByIdFromStore(DEFAULT_SHOWROOM_ID) ||
    localStore.getShowroomBySlugFromStore(DEFAULT_SHOWROOM_SLUG)!
  );
});

export async function dbGetShowroomBySlug(slug?: string): Promise<ShowroomConfig> {
  const targetSlug = await getActiveShowroomSlug(slug);
  return fetchShowroomByTargetSlug(targetSlug, Boolean(slug && slug.trim()));
}

/**
 * Strict exact-match lookup by URL slug (never falls back to default showcase).
 * Used by /s/[slug] and /api/workspace/select so unknown/guessed URLs return 404.
 */
export const dbFindShowroomByExactSlug = perRequestCache(async (slug: string): Promise<ShowroomConfig | null> => {
  const clean = (slug || '').trim().toLowerCase();
  if (!clean) return null;

  if (!isSupabaseConfigured()) {
    return (
      localStore
        .getAllShowroomsFromStore()
        .find((s) => s.slug.toLowerCase() === clean) || null
    );
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .select('*')
      .eq('slug', clean)
      .maybeSingle();

    if (!error && data) {
      return data as ShowroomConfig;
    }
    return null;
  } catch (err) {
    console.warn('Supabase dbFindShowroomByExactSlug error:', err);
    return null;
  }
});

/**
 * Strict exact-match lookup by immutable showroomId (never falls back to another showroom).
 */
export const dbFindShowroomByExactId = perRequestCache(async (showroomId: string): Promise<ShowroomConfig | null> => {
  const clean = (showroomId || '').trim();
  if (!clean) return null;

  if (!isSupabaseConfigured()) {
    return localStore.getAllShowroomsFromStore().find((s) => s.id === clean) || null;
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .select('*')
      .eq('id', clean)
      .maybeSingle();

    if (!error && data) {
      return data as ShowroomConfig;
    }
    return null;
  } catch (err) {
    console.warn('Supabase dbFindShowroomByExactId error:', err);
    return null;
  }
});

export const dbGetShowroomById = perRequestCache(async (showroomId?: string): Promise<ShowroomConfig | null> => {
  const clean = (showroomId || '').trim();
  if (!clean) return null;
  return dbFindShowroomByExactId(clean);
});

export async function dbGetAllShowrooms(): Promise<ShowroomConfig[]> {
  if (!isSupabaseConfigured()) {
    return localStore.getAllShowroomsFromStore();
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .select('*')
      .order('created_at', { ascending: true });

    if (!error && Array.isArray(data)) {
      return data as ShowroomConfig[];
    }
  } catch (err) {
    console.warn('Supabase dbGetAllShowrooms fallback:', err);
  }

  return localStore.getAllShowroomsFromStore();
}

export async function dbCreateTrialShowroom(input: {
  slug: string;
  name: string;
  short_code?: string;
  tagline?: string;
  address?: string;
  phone: string;
  whatsapp_number?: string;
  owner_name: string;
  owner_pin?: string;
  trial_days?: number;
  subscription_status?: SubscriptionStatus;
  plan_name?: string;
  encrypted_vault_key?: string | null;
  vault_salt?: string | null;
  seedStarterCatalog?: boolean;
}): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const cleanSlug =
    input.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || '';

  if (cleanSlug.length < 2 || !input.name.trim() || !input.owner_name.trim()) {
    return { success: false, error: 'Showroom Name, URL Slug (min 2 chars), and Owner Name are required.' };
  }

  const cleanPin = (input.owner_pin || '1234').trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    return { success: false, error: 'Initial Owner PIN must be exactly 4 digits.' };
  }

  let digits = (input.phone || '').replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return { success: false, error: 'Valid 10-digit Indian WhatsApp / phone number required.' };
  }

  if (!isSupabaseConfigured()) {
    try {
      const localRes = localStore.createShowroomInStore({
        ...input,
        slug: cleanSlug,
        phone: digits,
        whatsapp_number: digits,
        owner_pin: cleanPin,
      });
      return { success: true, showroom: localRes.showroom };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Showroom URL code already exists.' };
    }
  }

  try {
    const supabase = createServerClient();
    const { data: existing } = await supabase
      .from('showrooms')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (existing) {
      return { success: false, error: `Showroom URL code "${cleanSlug}" already exists.` };
    }

    const localRes = localStore.createShowroomInStore({
      ...input,
      slug: cleanSlug,
      phone: digits,
      whatsapp_number: digits,
      owner_pin: cleanPin,
    });

    const { error: srErr } = await supabase.from('showrooms').insert({
      id: localRes.showroom.id,
      slug: localRes.showroom.slug,
      name: localRes.showroom.name,
      short_code: localRes.showroom.short_code,
      tagline: localRes.showroom.tagline,
      address: localRes.showroom.address,
      phone: localRes.showroom.phone,
      whatsapp_number: localRes.showroom.whatsapp_number,
      owner_name: localRes.showroom.owner_name,
      subscription_status: localRes.showroom.subscription_status,
      trial_ends_at: localRes.showroom.trial_ends_at,
      plan_ends_at: localRes.showroom.plan_ends_at,
      plan_name: localRes.showroom.plan_name,
      encrypted_vault_key: localRes.showroom.encrypted_vault_key ?? null,
      vault_salt: localRes.showroom.vault_salt ?? null,
    });

    if (srErr) {
      localStore.deleteShowroomFromStore(localRes.showroom.id);
      return { success: false, error: srErr.message };
    }

    const { error: staffErr } = await supabase.from('staff').insert({
      id: localRes.ownerStaff.id,
      showroom_id: localRes.showroom.id,
      name: localRes.ownerStaff.name,
      pin: hashPin(cleanPin),
      role: 'admin',
      is_active: true,
    });

    if (staffErr) {
      await supabase.from('showrooms').delete().eq('id', localRes.showroom.id);
      localStore.deleteShowroomFromStore(localRes.showroom.id);
      return { success: false, error: `Failed to provision owner account: ${staffErr.message}` };
    }

    if (input.seedStarterCatalog) {
      const sampleProducts = localStore.getAllProducts().slice(0, 4);
      for (const p of sampleProducts) {
        await supabase.from('products').insert({
          id: `prod-${localRes.showroom.slug}-${Math.random().toString(36).slice(2, 8)}`,
          showroom_id: localRes.showroom.id,
          name: p.name,
          price: p.price,
          material: p.material,
          dimensions: p.dimensions,
          more_info: p.more_info || null,
          category: p.category || 'Living Room',
          image_url: p.image_url,
          stock_quantity: p.stock_quantity || 1,
          is_active: true,
        });
      }
    }

    return { success: true, showroom: localRes.showroom };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to create trial showroom.' };
  }
}

export type PlanActionType =
  | 'trial_7d'
  | 'trial_15d'
  | 'activate_30d'
  | 'activate_90d'
  | 'activate_180d'
  | 'activate_365d'
  | 'custom'
  | 'extend_trial_15d'
  | 'pause'
  | 'resume';

/**
 * Computes subscription fields for Super Admin plan switches, Pause (preserving dates),
 * and Resume (restoring saved trial/paid state or granting a safe 15-day trial if legacy null).
 */
export function resolveShowroomPlanUpdate(
  actionType: PlanActionType,
  existing?: ShowroomConfig | null,
  nowMs: number = Date.now(),
  customOptions?: { days: number; isTrial?: boolean }
): {
  subscription_status: SubscriptionStatus;
  trial_ends_at: string | null;
  plan_ends_at: string | null;
  plan_name: string;
} {
  const dayMs = 24 * 60 * 60 * 1000;

  if (actionType === 'trial_7d') {
    return {
      subscription_status: 'trial',
      trial_ends_at: new Date(nowMs + 7 * dayMs).toISOString(),
      plan_ends_at: null,
      plan_name: '7-Day Free Trial',
    };
  }
  if (actionType === 'trial_15d' || actionType === 'extend_trial_15d') {
    return {
      subscription_status: 'trial',
      trial_ends_at: new Date(nowMs + 15 * dayMs).toISOString(),
      plan_ends_at: null,
      plan_name: '15-Day Free Trial',
    };
  }
  if (actionType === 'activate_30d') {
    return {
      subscription_status: 'active',
      trial_ends_at: null,
      plan_ends_at: new Date(nowMs + 30 * dayMs).toISOString(),
      plan_name: '1 Month Plan (30 Days)',
    };
  }
  if (actionType === 'activate_90d') {
    return {
      subscription_status: 'active',
      trial_ends_at: null,
      plan_ends_at: new Date(nowMs + 90 * dayMs).toISOString(),
      plan_name: '3 Months Plan (90 Days)',
    };
  }
  if (actionType === 'activate_180d') {
    return {
      subscription_status: 'active',
      trial_ends_at: null,
      plan_ends_at: new Date(nowMs + 180 * dayMs).toISOString(),
      plan_name: '6 Months Plan (180 Days)',
    };
  }
  if (actionType === 'activate_365d') {
    return {
      subscription_status: 'active',
      trial_ends_at: null,
      plan_ends_at: new Date(nowMs + 365 * dayMs).toISOString(),
      plan_name: '1 Year Plan (365 Days)',
    };
  }
  if (actionType === 'custom') {
    const rawDays = Number(customOptions?.days || 30);
    const days = Math.max(1, Math.min(3650, Math.floor(Number.isFinite(rawDays) ? rawDays : 30)));
    const isTrial = Boolean(customOptions?.isTrial);
    const endIso = new Date(nowMs + days * dayMs).toISOString();
    const dayWord = days === 1 ? 'Day' : 'Days';
    return {
      subscription_status: isTrial ? 'trial' : 'active',
      trial_ends_at: isTrial ? endIso : null,
      plan_ends_at: isTrial ? null : endIso,
      plan_name: isTrial
        ? `Custom Trial (${days} ${dayWord})`
        : `Custom Plan (${days} ${dayWord})`,
    };
  }
  if (actionType === 'pause') {
    return {
      subscription_status: 'paused',
      trial_ends_at: existing?.trial_ends_at ?? null,
      plan_ends_at: existing?.plan_ends_at ?? null,
      plan_name:
        existing?.plan_name && existing.plan_name !== 'Paused'
          ? existing.plan_name
          : 'Paused',
    };
  }

  // actionType === 'resume'
  if (existing?.plan_ends_at) {
    return {
      subscription_status: 'active',
      trial_ends_at: existing.trial_ends_at ?? null,
      plan_ends_at: existing.plan_ends_at,
      plan_name:
        existing.plan_name && existing.plan_name !== 'Paused'
          ? existing.plan_name
          : '1 Month Plan (30 Days)',
    };
  }
  if (existing?.trial_ends_at) {
    return {
      subscription_status: 'trial',
      trial_ends_at: existing.trial_ends_at,
      plan_ends_at: null,
      plan_name:
        existing.plan_name && existing.plan_name !== 'Paused'
          ? existing.plan_name
          : '15-Day Free Trial',
    };
  }

  return {
    subscription_status: 'trial',
    trial_ends_at: new Date(nowMs + 15 * dayMs).toISOString(),
    plan_ends_at: null,
    plan_name: '15-Day Free Trial (Resumed)',
  };
}

export async function dbUpdateShowroomSubscription(
  showroomId: string,
  updates: {
    subscription_status: SubscriptionStatus;
    trial_ends_at?: string | null;
    plan_ends_at?: string | null;
    plan_name?: string;
  }
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const localUpdated = localStore.updateShowroomInStore(showroomId, updates);

  if (!isSupabaseConfigured()) {
    return localUpdated
      ? { success: true, showroom: localUpdated }
      : { success: false, error: 'Showroom not found.' };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .update({
        subscription_status: updates.subscription_status,
        trial_ends_at: updates.trial_ends_at ?? null,
        plan_ends_at: updates.plan_ends_at ?? null,
        ...(updates.plan_name ? { plan_name: updates.plan_name } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', showroomId)
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, showroom: data as ShowroomConfig };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update subscription.' };
  }
}

export async function dbUpdateShowroomSlug(
  showroomId: string,
  newSlug: string
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const cleanSlug = (newSlug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (cleanSlug.length < 4) {
    return { success: false, error: 'Invalid showroom URL slug.' };
  }

  const allLocal = localStore.getAllShowroomsFromStore();
  if (allLocal.some((s) => s.slug.toLowerCase() === cleanSlug && s.id !== showroomId)) {
    return { success: false, error: 'Generated URL slug collided. Please retry.' };
  }

  if (!isSupabaseConfigured()) {
    const updated = localStore.updateShowroomInStore(showroomId, { slug: cleanSlug });
    return updated
      ? { success: true, showroom: updated }
      : { success: false, error: 'Showroom not found.' };
  }

  try {
    const supabase = createServerClient();
    const { data: collision } = await supabase
      .from('showrooms')
      .select('id')
      .eq('slug', cleanSlug)
      .neq('id', showroomId)
      .maybeSingle();

    if (collision) {
      return { success: false, error: 'Generated URL slug collided. Please retry.' };
    }

    const { data, error } = await supabase
      .from('showrooms')
      .update({ slug: cleanSlug, updated_at: new Date().toISOString() })
      .eq('id', showroomId)
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    localStore.updateShowroomInStore(showroomId, { slug: cleanSlug });
    return { success: true, showroom: data as ShowroomConfig };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to rotate showroom URL.' };
  }
}

export async function dbDeleteShowroomWorkspace(
  showroomId: string
): Promise<{ success: boolean; error?: string }> {
  if (!showroomId || showroomId === DEFAULT_SHOWROOM_ID) {
    return { success: false, error: 'Primary showroom workspace cannot be deleted.' };
  }

  localStore.deleteShowroomFromStore(showroomId);

  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data: sr } = await supabase
      .from('showrooms')
      .select('slug')
      .eq('id', showroomId)
      .maybeSingle();

    if (sr?.slug === DEFAULT_SHOWROOM_SLUG) {
      return { success: false, error: 'Primary showroom workspace cannot be deleted.' };
    }

    await supabase.from('followups').delete().eq('showroom_id', showroomId);
    await supabase.from('quotes').delete().eq('showroom_id', showroomId);
    await supabase.from('products').delete().eq('showroom_id', showroomId);
    await supabase.from('staff').delete().eq('showroom_id', showroomId);
    const { error } = await supabase.from('showrooms').delete().eq('id', showroomId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete showroom.' };
  }
}

export async function dbUpdateShowroomBranding(
  showroomId: string,
  updates: {
    logo_url?: string | null;
    signature_url?: string | null;
    signatory_name?: string | null;
    signatory_title?: string | null;
  }
): Promise<{ success: boolean; showroom?: ShowroomConfig; error?: string }> {
  const uploadedLogo =
    updates.logo_url !== undefined
      ? await uploadBrandingAssetIfNeeded(updates.logo_url, showroomId, 'logo')
      : undefined;
  const uploadedSignature =
    updates.signature_url !== undefined
      ? await uploadBrandingAssetIfNeeded(updates.signature_url, showroomId, 'signature')
      : undefined;

  const cleanUpdates: Partial<ShowroomConfig> = {
    ...(uploadedLogo !== undefined ? { logo_url: uploadedLogo } : {}),
    ...(uploadedSignature !== undefined ? { signature_url: uploadedSignature } : {}),
    ...(updates.signatory_name !== undefined
      ? { signatory_name: updates.signatory_name?.trim() || null }
      : {}),
    ...(updates.signatory_title !== undefined
      ? { signatory_title: updates.signatory_title?.trim() || null }
      : {}),
  };

  const localUpdated = localStore.updateShowroomInStore(showroomId, cleanUpdates);

  if (!isSupabaseConfigured()) {
    return localUpdated
      ? { success: true, showroom: localUpdated }
      : { success: false, error: 'Showroom not found.' };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('showrooms')
      .update({
        ...cleanUpdates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', showroomId)
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, showroom: data as ShowroomConfig };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update showroom branding.' };
  }
}

export async function dbSaveShowroomEncryptedVaultKey(
  showroomId: string,
  encryptedVaultKey: string,
  vaultSalt: string,
  onlyIfUnset: boolean = false
): Promise<{ success: boolean; alreadySet?: boolean; showroom?: ShowroomConfig; error?: string }> {
  const existingLocal = localStore.getAllShowroomsFromStore().find((s) => s.id === showroomId);
  if (onlyIfUnset && existingLocal?.encrypted_vault_key) {
    return { success: true, alreadySet: true, showroom: existingLocal };
  }

  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const localUpdated = localStore.updateShowroomInStore(showroomId, {
      encrypted_vault_key: encryptedVaultKey,
      vault_salt: vaultSalt,
    });
    return localUpdated
      ? { success: true, showroom: localUpdated }
      : { success: false, error: 'Showroom not found.' };
  }

  try {
    const supabase = createServerClient();
    if (onlyIfUnset) {
      const { data: currentRow } = await supabase
        .from('showrooms')
        .select('*')
        .eq('id', showroomId)
        .maybeSingle();
      if (currentRow?.encrypted_vault_key) {
        return { success: true, alreadySet: true, showroom: currentRow as ShowroomConfig };
      }
    }

    localStore.updateShowroomInStore(showroomId, {
      encrypted_vault_key: encryptedVaultKey,
      vault_salt: vaultSalt,
    });

    const { data, error } = await supabase
      .from('showrooms')
      .update({
        encrypted_vault_key: encryptedVaultKey,
        vault_salt: vaultSalt,
        updated_at: nowIso,
      })
      .eq('id', showroomId)
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, showroom: data as ShowroomConfig };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save encrypted vault key.' };
  }
}

/* =====================================================================
 * STAFF & AUTHENTICATION
 * ===================================================================== */

export async function dbGetAllStaff(showroomId: string = DEFAULT_SHOWROOM_ID): Promise<StaffMember[]> {
  if (!isSupabaseConfigured()) {
    return localStore
      .getAllStaffMembers()
      .filter((s) => (s.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId);
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('showroom_id', showroomId)
      .order('created_at', { ascending: true });

    if (!error && Array.isArray(data)) {
      return data as StaffMember[];
    }
  } catch (err) {
    console.warn('Supabase dbGetAllStaff fallback:', err);
  }

  return localStore
    .getAllStaffMembers()
    .filter((s) => (s.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId);
}

export async function dbVerifyPin(
  pin: string,
  showroomId: string = DEFAULT_SHOWROOM_ID,
  requireAdmin: boolean = false
): Promise<{ success: boolean; staff?: StaffSession; error?: string }> {
  if (!isSupabaseConfigured()) {
    const staffList = await dbGetAllStaff(showroomId);
    const match = staffList.find((s) => s.is_active && verifyPinAgainstStored(pin, s.pin));
    if (match) {
      if (requireAdmin && match.role !== 'admin') {
        return { success: false, error: 'Unauthorized. This PIN does not have Admin privileges.' };
      }
      if (!isHashedPin(match.pin)) {
        localStore.updateStaffPin(match.id, pin);
      }
      return {
        success: true,
        staff: { id: match.id, name: match.name, role: match.role },
      };
    }
    return { success: false, error: 'Incorrect PIN.' };
  }

  try {
    const supabase = createServerClient();
    let query = supabase
      .from('staff')
      .select('id, name, role, is_active, pin')
      .eq('showroom_id', showroomId)
      .eq('is_active', true);

    if (requireAdmin) {
      query = query.eq('role', 'admin');
    }

    const { data, error } = await query;

    if (!error && Array.isArray(data)) {
      const checks = await Promise.all(
        data.map(async (s: any) => ((await verifyPinAgainstStoredAsync(pin, s.pin)) ? s : null))
      );
      const found = checks.find(Boolean);
      if (found) {
        if (requireAdmin && found.role !== 'admin') {
          return { success: false, error: 'Unauthorized. This PIN does not have Admin privileges.' };
        }
        // Auto-upgrade legacy plaintext PIN row in Supabase to scrypt hash transparently
        if (!isHashedPin(found.pin)) {
          await supabase
            .from('staff')
            .update({ pin: hashPin(pin), updated_at: new Date().toISOString() })
            .eq('id', found.id)
            .eq('showroom_id', showroomId);
        }
        return {
          success: true,
          staff: { id: found.id, name: found.name, role: found.role as StaffRole },
        };
      }
      return {
        success: false,
        error: requireAdmin
          ? 'Unauthorized. The entered PIN does not match an active Owner account.'
          : 'Incorrect PIN. Please check your credentials or ask the owner.',
      };
    }
  } catch (err) {
    console.error('Supabase dbVerifyPin error:', err);
    return {
      success: false,
      error: 'Unable to reach showroom database right now. Please try again in a moment.',
    };
  }

  return { success: false, error: 'Failed to verify credentials.' };
}

export async function dbCreateStaff(
  name: string,
  pin: string,
  role: StaffRole = 'sales',
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; staff?: StaffMember; error?: string }> {
  const existing = await dbGetAllStaff(showroomId);
  const conflict = existing.find((s) => s.is_active && verifyPinAgainstStored(pin, s.pin));
  if (conflict) {
    return {
      success: false,
      error: `PIN ${pin} is already assigned to "${conflict.name}". Every staff member must have a unique PIN.`,
    };
  }

  const created = localStore.addStaffMember(name, pin, role);
  created.showroom_id = showroomId;
  const maskedStaff: StaffMember = { ...created, pin: '••••' };

  if (!isSupabaseConfigured()) {
    return { success: true, staff: maskedStaff };
  }

  try {
    const supabase = createServerClient();
    const { error } = await supabase.from('staff').insert({
      id: created.id,
      showroom_id: showroomId,
      name: created.name,
      pin: created.pin,
      role: created.role,
      is_active: true,
    });
    if (error) return { success: false, error: error.message };
    return { success: true, staff: maskedStaff };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save staff member.' };
  }
}

function assertLocalOwnership(recordShowroomId: string | undefined, expectedShowroomId: string): boolean {
  return (recordShowroomId || DEFAULT_SHOWROOM_ID) === expectedShowroomId;
}

export async function dbUpdateStaffPin(
  id: string,
  newPin: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  const existing = await dbGetAllStaff(showroomId);
  const target = existing.find((s) => s.id === id);
  if (!target) {
    return { success: false, error: 'Staff member not found in this showroom.' };
  }
  const conflict = existing.find(
    (s) => s.is_active && s.id !== id && verifyPinAgainstStored(newPin, s.pin)
  );
  if (conflict) {
    return {
      success: false,
      error: `PIN ${newPin} is already in use by "${conflict.name}".`,
    };
  }

  if (!isSupabaseConfigured()) {
    localStore.updateStaffPin(id, newPin);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('staff')
      .update({ pin: hashPin(newPin), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('showroom_id', showroomId)
      .select('id')
      .maybeSingle();
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Staff member not found in this showroom.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update staff PIN.' };
  }
}

export async function dbUpdateStaffMember(
  id: string,
  name: string,
  pin: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; staff?: StaffMember; error?: string }> {
  const existing = await dbGetAllStaff(showroomId);
  const target = existing.find((s) => s.id === id);
  if (!target) {
    return { success: false, error: 'Staff member not found in this showroom.' };
  }
  const cleanPin = (pin || '').trim();
  if (cleanPin) {
    const conflict = existing.find(
      (s) => s.is_active && s.id !== id && verifyPinAgainstStored(cleanPin, s.pin)
    );
    if (conflict) {
      return {
        success: false,
        error: `PIN ${cleanPin} is already in use by "${conflict.name}".`,
      };
    }
  }

  if (!isSupabaseConfigured()) {
    const localRes = localStore.updateStaffMember(id, name, cleanPin);
    return localRes.success && localRes.staff
      ? { success: true, staff: { ...localRes.staff, pin: '••••' } }
      : localRes;
  }

  try {
    const supabase = createServerClient();
    const updates: Record<string, any> = {
      name: name.trim(),
      updated_at: new Date().toISOString(),
    };
    if (cleanPin) {
      updates.pin = hashPin(cleanPin);
    }

    const { data, error } = await supabase
      .from('staff')
      .update(updates)
      .eq('id', id)
      .eq('showroom_id', showroomId)
      .select('*')
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Staff member not found in this showroom.' };
    return { success: true, staff: { ...(data as StaffMember), pin: '••••' } };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update staff details.' };
  }
}

export async function dbToggleStaffStatus(
  id: string,
  isActive: boolean,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  const staffList = await dbGetAllStaff(showroomId);
  const target = staffList.find((s) => s.id === id);
  if (!target) {
    return { success: false, error: 'Staff member not found in this showroom.' };
  }
  if (target.role === 'admin' && !isActive) {
    return { success: false, error: 'The primary Showroom Owner account cannot be deactivated.' };
  }

  if (!isSupabaseConfigured()) {
    localStore.toggleStaffActiveStatus(id, isActive);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('staff')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('showroom_id', showroomId)
      .select('id')
      .maybeSingle();
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Staff member not found in this showroom.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update staff status.' };
  }
}

export async function dbDeleteStaff(
  id: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  const staffList = await dbGetAllStaff(showroomId);
  const target = staffList.find((s) => s.id === id);
  if (!target) {
    return { success: false, error: 'Staff member not found in this showroom.' };
  }
  if (target.role === 'admin') {
    return { success: false, error: 'The primary Showroom Owner account cannot be deleted.' };
  }

  if (!isSupabaseConfigured()) {
    localStore.deleteStaffMember(id);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('staff')
      .delete()
      .eq('id', id)
      .eq('showroom_id', showroomId)
      .select('id')
      .maybeSingle();
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Staff member not found in this showroom.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete staff member.' };
  }
}

/* =====================================================================
 * PRODUCTS & STOCK MANAGEMENT
 * ===================================================================== */

export async function dbGetAllProducts(showroomId: string = DEFAULT_SHOWROOM_ID): Promise<Product[]> {
  if (!isSupabaseConfigured()) {
    return localStore
      .getAllProducts()
      .filter((p) => (p.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId);
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('showroom_id', showroomId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      return data.map((p: any) => ({
        ...p,
        price: Number(p.price),
        stock_quantity: p.stock_quantity ?? 1,
      })) as Product[];
    }
  } catch (err) {
    console.warn('Supabase dbGetAllProducts fallback:', err);
  }

  return localStore
    .getAllProducts()
    .filter((p) => (p.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId);
}

export async function dbAddProduct(
  productData: {
    name: string;
    price: number;
    material: string;
    dimensions: string;
    more_info?: string;
    image_url?: string;
    category?: string;
    is_active?: boolean;
    stock_quantity?: number;
  },
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; product?: Product; error?: string }> {
  const uploadedUrl = await uploadProductImageIfNeeded(productData.image_url, showroomId);
  const newProd = localStore.addNewProduct({
    ...productData,
    image_url: uploadedUrl,
  });
  newProd.showroom_id = showroomId;

  if (!isSupabaseConfigured()) {
    return { success: true, product: newProd };
  }

  try {
    const supabase = createServerClient();
    const { error } = await supabase.from('products').insert({
      id: newProd.id,
      showroom_id: showroomId,
      name: newProd.name,
      price: newProd.price,
      material: newProd.material,
      dimensions: newProd.dimensions,
      more_info: newProd.more_info || null,
      category: newProd.category || 'Living Room',
      image_url: newProd.image_url,
      stock_quantity: newProd.stock_quantity ?? 1,
      is_active: newProd.is_active,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, product: newProd };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to insert product.' };
  }
}

export async function dbUpdateProduct(
  productId: string,
  productData: Partial<Product>,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; product?: Product; error?: string }> {
  let resolvedUrl = productData.image_url;
  if (resolvedUrl && resolvedUrl.startsWith('data:image/')) {
    resolvedUrl = await uploadProductImageIfNeeded(resolvedUrl, showroomId);
  }

  if (!isSupabaseConfigured()) {
    const localProd = localStore.getAllProducts().find((p) => p.id === productId);
    if (!localProd || !assertLocalOwnership(localProd.showroom_id, showroomId)) {
      return { success: false, error: 'Product not found in this showroom.' };
    }
    const localUpdated = localStore.updateProduct(productId, {
      ...productData,
      ...(resolvedUrl ? { image_url: resolvedUrl } : {}),
    });
    return localUpdated
      ? { success: true, product: localUpdated }
      : { success: false, error: 'Product not found.' };
  }

  try {
    const supabase = createServerClient();
    const updatePayload: any = {
      updated_at: new Date().toISOString(),
    };
    if (productData.name !== undefined) updatePayload.name = productData.name.trim();
    if (productData.price !== undefined) updatePayload.price = Number(productData.price);
    if (productData.material !== undefined) updatePayload.material = productData.material.trim();
    if (productData.dimensions !== undefined) updatePayload.dimensions = productData.dimensions.trim();
    if (productData.more_info !== undefined) updatePayload.more_info = productData.more_info?.trim() || null;
    if (resolvedUrl !== undefined) updatePayload.image_url = resolvedUrl;
    if (productData.category !== undefined) updatePayload.category = productData.category.trim();
    if (productData.stock_quantity !== undefined) {
      updatePayload.stock_quantity = Math.max(0, Number(productData.stock_quantity));
    }
    if (productData.is_active !== undefined) updatePayload.is_active = productData.is_active;

    const { data, error } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', productId)
      .eq('showroom_id', showroomId)
      .select('*')
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Product not found in this showroom.' };
    return {
      success: true,
      product: { ...data, price: Number(data.price) } as Product,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update product.' };
  }
}

export async function dbDeleteProduct(
  productId: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    const localProd = localStore.getAllProducts().find((p) => p.id === productId);
    if (!localProd || !assertLocalOwnership(localProd.showroom_id, showroomId)) {
      return { success: false, error: 'Product not found in this showroom.' };
    }
    localStore.deleteProduct(productId);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', productId)
      .eq('showroom_id', showroomId)
      .select('id')
      .maybeSingle();
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Product not found in this showroom.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete product.' };
  }
}

export async function dbToggleProductActive(
  productId: string,
  isActive: boolean,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    const localProd = localStore.getAllProducts().find((p) => p.id === productId);
    if (!localProd || !assertLocalOwnership(localProd.showroom_id, showroomId)) {
      return { success: false, error: 'Product not found in this showroom.' };
    }
    localStore.toggleProductActive(productId, isActive);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('products')
      .update({
        is_active: isActive,
        ...(isActive ? {} : { stock_quantity: 0 }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('showroom_id', showroomId)
      .select('id')
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Product not found in this showroom.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to toggle stock status.' };
  }
}

export async function dbRestockProduct(
  productId: string,
  quantityToAdd: number,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; newStock?: number; error?: string }> {
  if (!isSupabaseConfigured()) {
    const localProd = localStore.getAllProducts().find((p) => p.id === productId);
    if (!localProd || !assertLocalOwnership(localProd.showroom_id, showroomId)) {
      return { success: false, error: 'Product not found in this showroom.' };
    }
    const localRes = localStore.restockProduct(productId, quantityToAdd);
    return { success: localRes.success, newStock: localRes.newStock };
  }

  try {
    const supabase = createServerClient();
    const { data: prod, error: fetchErr } = await supabase
      .from('products')
      .select('stock_quantity')
      .eq('id', productId)
      .eq('showroom_id', showroomId)
      .single();

    if (fetchErr || !prod) {
      return { success: false, error: 'Product not found.' };
    }

    const nextStock = (Number(prod.stock_quantity) || 0) + quantityToAdd;
    const { error: updErr } = await supabase
      .from('products')
      .update({
        stock_quantity: nextStock,
        is_active: nextStock > 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('showroom_id', showroomId);

    if (updErr) return { success: false, error: updErr.message };
    return { success: true, newStock: nextStock };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to restock product.' };
  }
}

export async function dbDecrementProductStock(
  productId: string,
  quantityToDeduct: number = 1,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{
  success: boolean;
  remainingStock: number;
  isSoldOut: boolean;
  product?: Product;
}> {
  if (!isSupabaseConfigured()) {
    const localProd = localStore.getAllProducts().find((p) => p.id === productId);
    if (!localProd || !assertLocalOwnership(localProd.showroom_id, showroomId)) {
      return { success: false, remainingStock: 0, isSoldOut: false };
    }
    return localStore.decrementProductStock(productId, quantityToDeduct);
  }

  try {
    const supabase = createServerClient();
    const { data: prod, error: fetchErr } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .eq('showroom_id', showroomId)
      .single();

    if (fetchErr || !prod) {
      return { success: false, remainingStock: 0, isSoldOut: true };
    }

    const currentStock = Number(prod.stock_quantity ?? 1);
    const remainingStock = Math.max(0, currentStock - quantityToDeduct);
    const isSoldOut = remainingStock <= 0;

    await supabase
      .from('products')
      .update({
        stock_quantity: remainingStock,
        is_active: !isSoldOut,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('showroom_id', showroomId);

    return {
      success: true,
      remainingStock,
      isSoldOut,
      product: {
        ...prod,
        price: Number(prod.price),
        stock_quantity: remainingStock,
        is_active: !isSoldOut,
      } as Product,
    };
  } catch (err) {
    console.error('Supabase dbDecrementProductStock error:', err);
    return { success: false, remainingStock: 0, isSoldOut: false };
  }
}

/* =====================================================================
 * QUOTES & FOLLOW-UPS ENGINE
 * ===================================================================== */

function mapSupabaseQuoteRow(q: any): localStore.StoredQuote {
  const rawItems = q.quote_items || [];
  const items: localStore.StoredQuoteItem[] = rawItems.map((it: any) => {
    const prod = it.product || {};
    return {
      id: it.id,
      price_at_time: Number(it.price_at_time || 0),
      quantity: it.quantity || 1,
      product: {
        id: it.product_id || prod.id,
        name: it.product_name || prod.name || 'Furniture Piece',
        material: it.product_material || prod.material || 'Solid Teak Wood & Premium Finish',
        dimensions: it.product_dimensions || prod.dimensions || 'Showroom Standard Dimensions',
        more_info: it.product_more_info || prod.more_info,
        image_url: it.product_image_url || prod.image_url,
      },
    };
  });

  const firstItemName = items[0]?.product?.name || q.items_summary || 'Furniture Item';
  const itemsSummary =
    q.items_summary ||
    (items.length > 1 ? `${firstItemName} + ${items.length - 1} more` : firstItemName);

  const staffName = q.staff_name || q.staff?.name || 'Showroom Staff';
  const rowShowroomId = q.showroom_id || DEFAULT_SHOWROOM_ID;

  return {
    id: q.id,
    showroom_id: rowShowroomId,
    created_at: q.created_at,
    updated_at: q.updated_at,
    customer_name: decryptShowroomPii(q.customer_name, rowShowroomId, 'Protected Client') || 'Walk-in Customer',
    customer_whatsapp: decryptShowroomPii(q.customer_whatsapp, rowShowroomId, ''),
    subtotal: Number(q.subtotal || 0),
    discount_type: (q.discount_type || 'percentage') as DiscountType,
    discount_value: Number(q.discount_value || 0),
    final_price: Number(q.final_price || 0),
    advance_deposit: q.advance_deposit ? Number(q.advance_deposit) : undefined,
    order_notes: q.order_notes
      ? decryptShowroomPii(q.order_notes, rowShowroomId, '') || undefined
      : undefined,
    status: q.status as QuoteStatus,
    staffName,
    itemsSummary,
    itemsCount: q.items_count || items.length || 1,
    staff: q.staff_id
      ? { id: q.staff_id, name: staffName, role: q.staff?.role || 'sales' }
      : undefined,
    items,
    quote_items: items.map((it) => ({
      id: it.id,
      price_at_time: it.price_at_time,
      product: {
        name: it.product.name,
        image_url: it.product.image_url,
      },
    })),
  };
}

function decryptStoredQuote(
  q: localStore.StoredQuote,
  fallbackShowroomId: string
): localStore.StoredQuote {
  const sid = q.showroom_id || fallbackShowroomId;
  return {
    ...q,
    customer_name: q.customer_name
      ? decryptShowroomPii(q.customer_name, sid, 'Protected Client')
      : q.customer_name,
    customer_whatsapp: decryptShowroomPii(q.customer_whatsapp, sid, ''),
    order_notes: q.order_notes
      ? decryptShowroomPii(q.order_notes, sid, '') || undefined
      : undefined,
  };
}

export async function dbGetAllQuotes(
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<localStore.StoredQuote[]> {
  if (!isSupabaseConfigured()) {
    return localStore
      .getAllQuotes()
      .filter((q) => (q.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId)
      .map((q) => decryptStoredQuote(q, showroomId));
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('quotes')
      .select(`
        *,
        quote_items (*)
      `)
      .eq('showroom_id', showroomId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      return data.map(mapSupabaseQuoteRow);
    }
  } catch (err) {
    console.warn('Supabase dbGetAllQuotes fallback:', err);
  }

  return localStore
    .getAllQuotes()
    .filter((q) => (q.showroom_id || DEFAULT_SHOWROOM_ID) === showroomId)
    .map((q) => decryptStoredQuote(q, showroomId));
}

export async function dbGetQuoteById(id: string): Promise<localStore.StoredQuote | null> {
  if (!id) return null;

  if (!isSupabaseConfigured()) {
    const local = localStore.getQuoteById(id);
    return local ? decryptStoredQuote(local, local.showroom_id || DEFAULT_SHOWROOM_ID) : null;
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('quotes')
      .select(`
        *,
        quote_items (*)
      `)
      .eq('id', id)
      .maybeSingle();

    if (!error && data) {
      return mapSupabaseQuoteRow(data);
    }
  } catch (err) {
    console.warn('Supabase dbGetQuoteById fallback:', err);
  }

  const local = localStore.getQuoteById(id);
  return local ? decryptStoredQuote(local, local.showroom_id || DEFAULT_SHOWROOM_ID) : null;
}

export async function dbSaveQuoteAndFollowUp(
  quote: localStore.StoredQuote,
  staffId: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; quoteId: string; error?: string }> {
  const encCustomerName = encryptShowroomPii(quote.customer_name || 'Walk-in Customer', showroomId);
  const encCustomerWhatsapp = encryptShowroomPii(quote.customer_whatsapp, showroomId);
  const encOrderNotes = quote.order_notes
    ? encryptShowroomPii(quote.order_notes, showroomId)
    : undefined;

  localStore.saveNewQuote({
    ...quote,
    showroom_id: showroomId,
    customer_name: encCustomerName,
    customer_whatsapp: encCustomerWhatsapp,
    order_notes: encOrderNotes,
  });
  localStore.assignQuoteToStaff(
    quote.id,
    staffId,
    quote.staffName,
    encCustomerWhatsapp,
    quote.itemsSummary,
    quote.final_price,
    encCustomerName,
    encOrderNotes,
    quote.advance_deposit,
    showroomId
  );

  if (!isSupabaseConfigured()) {
    return { success: true, quoteId: quote.id };
  }

  try {
    const supabase = createServerClient();

    const { error: qErr } = await supabase.from('quotes').insert({
      id: quote.id,
      showroom_id: showroomId,
      staff_id: staffId,
      staff_name: quote.staffName,
      customer_name: encCustomerName,
      customer_whatsapp: encCustomerWhatsapp,
      subtotal: Number(quote.subtotal.toFixed(2)),
      discount_type: quote.discount_type || 'percentage',
      discount_value: Number((quote.discount_value || 0).toFixed(2)),
      final_price: Number(quote.final_price.toFixed(2)),
      advance_deposit: quote.advance_deposit ? Number(quote.advance_deposit.toFixed(2)) : 0,
      order_notes: encOrderNotes || null,
      items_summary: quote.itemsSummary,
      items_count: quote.itemsCount || quote.items.length || 1,
      status: quote.status,
      created_at: quote.created_at,
      updated_at: quote.updated_at || quote.created_at,
    });

    if (qErr) {
      return { success: false, quoteId: quote.id, error: qErr.message };
    }

    if (quote.items && quote.items.length > 0) {
      const itemsRows = quote.items.map((it) => ({
        id: it.id,
        quote_id: quote.id,
        product_id: it.product?.id || null,
        product_name: it.product?.name || 'Furniture Piece',
        product_material: it.product?.material || 'Handcrafted Solid Wood',
        product_dimensions: it.product?.dimensions || 'Standard Showroom Size',
        product_more_info: it.product?.more_info || null,
        product_image_url: it.product?.image_url || null,
        price_at_time: Number(it.price_at_time || 0),
        quantity: it.quantity || 1,
      }));
      await supabase.from('quote_items').insert(itemsRows);
    }

    if (quote.status !== 'closed') {
      await supabase.from('followups').insert({
        id: `fu-${quote.id}`,
        showroom_id: showroomId,
        quote_id: quote.id,
        customer_name: encCustomerName,
        customer_whatsapp: encCustomerWhatsapp,
        assigned_staff_id: staffId,
        assigned_staff_name: quote.staffName,
        items_summary: quote.itemsSummary,
        quoted_amount: quote.final_price,
        status: 'pending',
        priority: quote.final_price >= 200000 ? 'high' : 'normal',
        manager_note: `Quoted ${quote.itemsSummary} - assigned to ${quote.staffName}`,
        order_notes: encOrderNotes || null,
        advance_deposit: quote.advance_deposit || null,
        scheduled_for: new Date().toISOString(),
        last_updated: new Date().toISOString(),
      });
    }

    return { success: true, quoteId: quote.id };
  } catch (err: any) {
    return { success: false, quoteId: quote.id, error: err?.message || 'Failed to save quote.' };
  }
}

function decryptStoredFollowUp(f: FollowUpLead, showroomId: string): FollowUpLead {
  const sid = f.showroom_id || showroomId;
  return {
    ...f,
    customerName: decryptShowroomPii(f.customerName, sid, 'Protected Client') || 'Customer',
    customerWhatsapp: decryptShowroomPii(f.customerWhatsapp, sid, ''),
    orderNotes: f.orderNotes ? decryptShowroomPii(f.orderNotes, sid, '') || undefined : undefined,
    managerNote: f.managerNote ? decryptShowroomPii(f.managerNote, sid, '') : '',
  };
}

export async function dbGetAllFollowUps(
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<FollowUpLead[]> {
  if (!isSupabaseConfigured()) {
    return localStore
      .getAllFollowUps()
      .filter((f) => ((f as any).showroom_id || DEFAULT_SHOWROOM_ID) === showroomId)
      .map((f) => decryptStoredFollowUp(f, showroomId));
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase
      .from('followups')
      .select('*')
      .eq('showroom_id', showroomId)
      .order('last_updated', { ascending: false });

    if (!error && Array.isArray(data)) {
      return data.map((f: any) => ({
        id: f.id,
        showroom_id: f.showroom_id || showroomId,
        customerName: decryptShowroomPii(f.customer_name, showroomId, 'Protected Client') || 'Customer',
        customerWhatsapp: decryptShowroomPii(f.customer_whatsapp, showroomId, ''),
        assignedStaffId: f.assigned_staff_id,
        assignedStaffName: f.assigned_staff_name,
        quoteId: f.quote_id,
        itemsSummary: f.items_summary,
        quotedAmount: Number(f.quoted_amount || 0),
        status: f.status as FollowUpStatus,
        priority: (f.priority || 'normal') as 'high' | 'medium' | 'normal',
        managerNote: f.manager_note ? decryptShowroomPii(f.manager_note, showroomId, '') : '',
        orderNotes: f.order_notes
          ? decryptShowroomPii(f.order_notes, showroomId, '') || undefined
          : undefined,
        advanceDeposit: f.advance_deposit ? Number(f.advance_deposit) : undefined,
        scheduledFor: f.scheduled_for,
        lastUpdated: f.last_updated,
      }));
    }
  } catch (err) {
    console.warn('Supabase dbGetAllFollowUps fallback:', err);
  }

  return localStore
    .getAllFollowUps()
    .filter((f) => ((f as any).showroom_id || DEFAULT_SHOWROOM_ID) === showroomId)
    .map((f) => decryptStoredFollowUp(f, showroomId));
}

export async function dbAssignQuoteToStaff(
  quoteId: string,
  staffId: string,
  staffName: string,
  customerWhatsapp: string,
  itemsSummary: string,
  quotedAmount: number,
  customerName?: string,
  orderNotes?: string,
  advanceDeposit?: number,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  const encName = encryptShowroomPii(customerName || 'Customer', showroomId);
  const encPhone = encryptShowroomPii(customerWhatsapp, showroomId);
  const encOrderNotes = orderNotes ? encryptShowroomPii(orderNotes, showroomId) : undefined;

  if (!isSupabaseConfigured()) {
    const localQuote = localStore.getQuoteById(quoteId);
    if (localQuote && !assertLocalOwnership(localQuote.showroom_id, showroomId)) {
      return { success: false, error: 'Quote not found in this showroom.' };
    }
    const localStaff = staffId ? localStore.getAllStaffMembers().find((s) => s.id === staffId) : undefined;
    if (localStaff && !assertLocalOwnership(localStaff.showroom_id, showroomId)) {
      return { success: false, error: 'Selected staff member does not belong to this showroom.' };
    }
    localStore.assignQuoteToStaff(
      quoteId,
      staffId,
      staffName,
      encPhone,
      itemsSummary,
      quotedAmount,
      encName,
      encOrderNotes,
      advanceDeposit,
      showroomId
    );
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const nowIso = new Date().toISOString();

    const { data: quoteRow } = await supabase
      .from('quotes')
      .select('id, showroom_id')
      .eq('id', quoteId)
      .maybeSingle();
    if (!quoteRow || quoteRow.showroom_id !== showroomId) {
      return { success: false, error: 'Quote not found in this showroom.' };
    }

    if (staffId) {
      const { data: staffRow } = await supabase
        .from('staff')
        .select('id')
        .eq('id', staffId)
        .eq('showroom_id', showroomId)
        .maybeSingle();
      if (!staffRow) {
        return { success: false, error: 'Selected staff member does not belong to this showroom.' };
      }
    }

    await supabase
      .from('quotes')
      .update({
        staff_id: staffId,
        staff_name: staffName,
        updated_at: nowIso,
      })
      .eq('id', quoteId)
      .eq('showroom_id', showroomId);

    const { data: existingFu } = await supabase
      .from('followups')
      .select('id')
      .eq('quote_id', quoteId)
      .eq('showroom_id', showroomId)
      .maybeSingle();

    if (existingFu) {
      await supabase
        .from('followups')
        .update({
          assigned_staff_id: staffId,
          assigned_staff_name: staffName,
          manager_note: `Reassigned by Owner to ${staffName} — ${itemsSummary}`,
          last_updated: nowIso,
        })
        .eq('id', existingFu.id)
        .eq('showroom_id', showroomId);
    } else {
      await supabase.from('followups').insert({
        id: `fu-${quoteId}`,
        showroom_id: showroomId,
        quote_id: quoteId,
        customer_name: encName,
        customer_whatsapp: encPhone,
        assigned_staff_id: staffId,
        assigned_staff_name: staffName,
        items_summary: itemsSummary,
        quoted_amount: quotedAmount,
        status: 'pending',
        priority: quotedAmount >= 200000 ? 'high' : 'normal',
        manager_note: `Assigned by Owner to ${staffName} — ${itemsSummary}`,
        order_notes: encOrderNotes || null,
        advance_deposit: advanceDeposit || null,
        scheduled_for: nowIso,
        last_updated: nowIso,
      });
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to assign salesperson.' };
  }
}

export async function dbUpdateQuoteAndFollowUpStatus(
  quoteId: string,
  status: QuoteStatus,
  leadId?: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{
  success: boolean;
  affectedProducts?: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[];
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    if (quoteId) {
      const localQuote = localStore.getQuoteById(quoteId);
      if (localQuote && !assertLocalOwnership(localQuote.showroom_id, showroomId)) {
        return { success: false, error: 'Quote not found in this showroom.' };
      }
    }
    if (leadId) {
      const localLead = localStore.getAllFollowUps().find((f) => f.id === leadId);
      if (localLead && !assertLocalOwnership((localLead as any).showroom_id, showroomId)) {
        return { success: false, error: 'Follow-up lead not found in this showroom.' };
      }
    }
    if (status === 'closed') {
      const res = localStore.closeQuoteAndDeductInventory(quoteId, leadId);
      return { success: res.success, affectedProducts: res.affectedProducts };
    }
    if (quoteId) localStore.updateQuoteStatusInStore(quoteId, status);
    if (leadId) {
      localStore.updateFollowUpStatus(
        leadId,
        status === 'no_deal' ? 'lost' : status === 'contacted' ? 'called_interested' : 'pending'
      );
    }
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const nowIso = new Date().toISOString();

    let resolvedQuoteId = quoteId;
    if (!resolvedQuoteId && leadId) {
      const { data: fu } = await supabase
        .from('followups')
        .select('quote_id')
        .eq('id', leadId)
        .eq('showroom_id', showroomId)
        .maybeSingle();
      if (!fu) {
        return { success: false, error: 'Follow-up lead not found in this showroom.' };
      }
      if (fu.quote_id) resolvedQuoteId = fu.quote_id;
    }

    let previousStatus: QuoteStatus | null = null;
    if (resolvedQuoteId) {
      const { data: existingQuote } = await supabase
        .from('quotes')
        .select('status')
        .eq('id', resolvedQuoteId)
        .eq('showroom_id', showroomId)
        .maybeSingle();
      if (!existingQuote) {
        return { success: false, error: 'Quote not found in this showroom.' };
      }
      previousStatus = (existingQuote.status as QuoteStatus) || null;

      await supabase
        .from('quotes')
        .update({ status, updated_at: nowIso })
        .eq('id', resolvedQuoteId)
        .eq('showroom_id', showroomId);
    }

    const followUpStatus: FollowUpStatus =
      status === 'closed'
        ? 'deal_closed'
        : status === 'no_deal'
        ? 'lost'
        : status === 'contacted'
        ? 'called_interested'
        : 'pending';

    if (leadId) {
      await supabase
        .from('followups')
        .update({ status: followUpStatus, last_updated: nowIso })
        .eq('id', leadId)
        .eq('showroom_id', showroomId);
    }
    if (resolvedQuoteId) {
      await supabase
        .from('followups')
        .update({ status: followUpStatus, last_updated: nowIso })
        .eq('quote_id', resolvedQuoteId)
        .eq('showroom_id', showroomId);
    }

    const affectedProducts: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[] = [];

    if (resolvedQuoteId && previousStatus !== 'closed' && status === 'closed') {
      const { data: qItems } = await supabase
        .from('quote_items')
        .select('product_id, product_name, quantity')
        .eq('quote_id', resolvedQuoteId);

      if (qItems && qItems.length > 0) {
        for (const it of qItems) {
          if (it.product_id) {
            const dec = await dbDecrementProductStock(it.product_id, it.quantity || 1, showroomId);
            if (dec.success && dec.product) {
              affectedProducts.push({
                id: dec.product.id,
                name: dec.product.name,
                remainingStock: dec.remainingStock,
                isSoldOut: dec.isSoldOut,
              });
            }
          }
        }
      }
    } else if (resolvedQuoteId && previousStatus === 'closed' && status !== 'closed') {
      const { data: qItems } = await supabase
        .from('quote_items')
        .select('product_id, quantity')
        .eq('quote_id', resolvedQuoteId);

      if (qItems && qItems.length > 0) {
        for (const it of qItems) {
          if (it.product_id) {
            await dbRestockProduct(it.product_id, it.quantity || 1, showroomId);
          }
        }
      }
    }

    return { success: true, affectedProducts };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update quote status.' };
  }
}

export async function dbUpdateFollowUpStatus(
  leadId: string,
  newStatus: FollowUpStatus,
  notes?: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  const encNotes = notes !== undefined ? encryptShowroomPii(notes, showroomId) : undefined;
  if (!isSupabaseConfigured()) {
    const localLead = localStore.getAllFollowUps().find((f) => f.id === leadId);
    if (!localLead || !assertLocalOwnership((localLead as any).showroom_id, showroomId)) {
      return { success: false, error: 'Follow-up lead not found in this showroom.' };
    }
    localStore.updateFollowUpStatus(leadId, newStatus, encNotes);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const nowIso = new Date().toISOString();
    const { data: updatedLead, error } = await supabase
      .from('followups')
      .update({
        status: newStatus,
        ...(encNotes !== undefined ? { manager_note: encNotes } : {}),
        last_updated: nowIso,
      })
      .eq('id', leadId)
      .eq('showroom_id', showroomId)
      .select('quote_id')
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!updatedLead) return { success: false, error: 'Follow-up lead not found in this showroom.' };

    if (updatedLead.quote_id) {
      const mappedQuoteStatus: QuoteStatus =
        newStatus === 'deal_closed'
          ? 'closed'
          : newStatus === 'lost'
          ? 'no_deal'
          : newStatus === 'called_interested' || newStatus === 'called_no_answer'
          ? 'contacted'
          : 'pending';
      await dbUpdateQuoteAndFollowUpStatus(updatedLead.quote_id, mappedQuoteStatus, leadId, showroomId);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update follow-up status.' };
  }
}

export async function dbDeleteQuoteAndFollowUp(
  quoteId: string,
  showroomId: string = DEFAULT_SHOWROOM_ID
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    const localQuote = localStore.getQuoteById(quoteId);
    if (!localQuote || !assertLocalOwnership(localQuote.showroom_id, showroomId)) {
      return { success: false, error: 'Quote not found in this showroom.' };
    }
    localStore.deleteQuoteFromStore(quoteId);
    return { success: true };
  }

  try {
    const supabase = createServerClient();
    const { data: existing } = await supabase
      .from('quotes')
      .select('id')
      .eq('id', quoteId)
      .eq('showroom_id', showroomId)
      .maybeSingle();
    if (!existing) {
      return { success: false, error: 'Quote not found in this showroom.' };
    }

    await supabase
      .from('followups')
      .delete()
      .eq('quote_id', quoteId)
      .eq('showroom_id', showroomId);

    const { error } = await supabase
      .from('quotes')
      .delete()
      .eq('id', quoteId)
      .eq('showroom_id', showroomId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete customer record.' };
  }
}

export async function dbTestSupabaseHealth(): Promise<{
  envConfigured: boolean;
  tablesReady: boolean;
  showroomCount: number;
  error?: string;
}> {
  const configured = isSupabaseConfigured();
  if (!configured) {
    return {
      envConfigured: false,
      tablesReady: false,
      showroomCount: 0,
      error: 'Paste SUPABASE_SERVICE_ROLE_KEY in .env.local (and Vercel Env Vars) to activate cloud sync.',
    };
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase.from('showrooms').select('id');
    if (error) {
      return {
        envConfigured: true,
        tablesReady: false,
        showroomCount: 0,
        error: `Connected to Supabase, but tables are not created yet: ${error.message}`,
      };
    }
    return {
      envConfigured: true,
      tablesReady: true,
      showroomCount: Array.isArray(data) ? data.length : 0,
    };
  } catch (err: any) {
    return {
      envConfigured: true,
      tablesReady: false,
      showroomCount: 0,
      error: err?.message || 'Failed to verify Supabase connection.',
    };
  }
}
