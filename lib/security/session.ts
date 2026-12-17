import crypto from 'crypto';
import type { StaffSession } from '@/lib/types/database';

export const ADMIN_SESSION_COOKIE = 'showroom_admin_session';
export const SALES_SESSION_COOKIE = 'showroom_sales_session';
export const SUPER_ADMIN_SESSION_COOKIE = 'showroom_super_admin_session';
export const OWNER_HANDOFF_COOKIE = 'showroom_owner_handoff';

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface SignedAdminPayload {
  id: string;
  name: string;
  role: 'admin';
  showroomId: string;
  exp: number;
}

interface SignedSalesPayload {
  id: string;
  name: string;
  role: 'admin' | 'sales';
  showroomId: string;
  exp: number;
}

interface SignedSuperAdminPayload {
  role: 'super_admin';
  exp: number;
}

interface SignedHandoffPayload {
  id: string;
  name: string;
  role: 'admin';
  showroomId: string;
  nonce: string;
  exp: number;
}

let warnedMissingSessionSecret = false;

function getSessionSecret(): string {
  const configured = (
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.CRON_SECRET ||
    ''
  ).trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === 'production' && !warnedMissingSessionSecret) {
    warnedMissingSessionSecret = true;
    console.error(
      '[SECURITY] AUTH_SESSION_SECRET is missing in production. Set a 32+ char AUTH_SESSION_SECRET in Vercel Env Vars.'
    );
  }
  return `showroomos-local-${process.env.SUPER_ADMIN_PIN || '7860'}`;
}

export function signPayload(payload: object): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken<T extends { exp: number }>(token: string | undefined | null): T | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const data = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!data || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function getRequestCookieStore(): Promise<{ cookieStore: any | null; outsideHttpContext: boolean }> {
  try {
    const { cookies } = require('next/headers');
    const store = await cookies();
    store.get(ADMIN_SESSION_COOKIE);
    return { cookieStore: store, outsideHttpContext: false };
  } catch {
    return { cookieStore: null, outsideHttpContext: true };
  }
}

async function writeHttpCookie(name: string, value: string, maxAge?: number) {
  const { cookieStore } = await getRequestCookieStore();
  if (!cookieStore || typeof cookieStore.set !== 'function') return;
  try {
    cookieStore.set(name, value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      ...(maxAge !== undefined ? { maxAge } : {}),
    });
  } catch {
    // Ignored in read-only Server Component render contexts
  }
}

export async function setAdminSessionCookie(staff: StaffSession, showroomId: string) {
  const payload: SignedAdminPayload = {
    id: staff.id,
    name: staff.name,
    role: 'admin',
    showroomId,
    exp: Date.now() + DEFAULT_TTL_SECONDS * 1000,
  };
  await writeHttpCookie(ADMIN_SESSION_COOKIE, signPayload(payload));
}

export async function setSalesSessionCookie(staff: StaffSession, showroomId: string) {
  const payload: SignedSalesPayload = {
    id: staff.id,
    name: staff.name,
    role: staff.role,
    showroomId,
    exp: Date.now() + DEFAULT_TTL_SECONDS * 1000,
  };
  await writeHttpCookie(SALES_SESSION_COOKIE, signPayload(payload));
}

export async function setSuperAdminSessionCookie() {
  const payload: SignedSuperAdminPayload = {
    role: 'super_admin',
    exp: Date.now() + 60 * 60 * 12 * 1000, // 12 hours
  };
  await writeHttpCookie(SUPER_ADMIN_SESSION_COOKIE, signPayload(payload), 60 * 60 * 12);
}

export function createOwnerHandoffToken(staff: StaffSession, showroomId: string): string {
  const payload: SignedHandoffPayload = {
    id: staff.id,
    name: staff.name,
    role: 'admin',
    showroomId,
    nonce: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + 20 * 1000, // strictly 20 seconds
  };
  return signPayload(payload);
}

export async function clearAdminSessionCookie() {
  await writeHttpCookie(ADMIN_SESSION_COOKIE, '', 0);
}

export async function clearSalesSessionCookie() {
  await writeHttpCookie(SALES_SESSION_COOKIE, '', 0);
}

export async function clearSuperAdminSessionCookie() {
  await writeHttpCookie(SUPER_ADMIN_SESSION_COOKIE, '', 0);
}

export async function getServerAdminSession(expectedShowroomId?: string): Promise<StaffSession | null> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedAdminPayload>(raw);
  if (!parsed || parsed.role !== 'admin') return null;
  if (expectedShowroomId && parsed.showroomId !== expectedShowroomId) return null;
  return { id: parsed.id, name: parsed.name, role: 'admin' };
}

export async function getServerSalesSession(expectedShowroomId?: string): Promise<StaffSession | null> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;
  const raw = cookieStore.get(SALES_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedSalesPayload>(raw);
  if (!parsed) return null;
  if (expectedShowroomId && parsed.showroomId !== expectedShowroomId) return null;
  return { id: parsed.id, name: parsed.name, role: parsed.role };
}

/**
 * Extracts showroomId from any active verified Admin or Sales session cookie.
 * Used when a showroom URL slug has rotated so authenticated tabs stay locked to their showroom.
 */
export async function getActiveSessionShowroomId(): Promise<string | null> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;

  const adminRaw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const parsedAdmin = verifyToken<SignedAdminPayload>(adminRaw);
  if (parsedAdmin?.showroomId) return parsedAdmin.showroomId;

  const salesRaw = cookieStore.get(SALES_SESSION_COOKIE)?.value;
  const parsedSales = verifyToken<SignedSalesPayload>(salesRaw);
  if (parsedSales?.showroomId) return parsedSales.showroomId;

  return null;
}

export async function getServerOwnerHandoffSession(
  expectedShowroomId?: string
): Promise<StaffSession | null> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;
  const raw = cookieStore.get(OWNER_HANDOFF_COOKIE)?.value;
  const parsed = verifyToken<SignedHandoffPayload>(raw);
  if (!parsed || parsed.role !== 'admin') return null;
  if (expectedShowroomId && parsed.showroomId !== expectedShowroomId) return null;
  return { id: parsed.id, name: parsed.name, role: 'admin' };
}

export async function isServerSuperAdminAuthenticated(): Promise<boolean> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return false;
  const raw = cookieStore.get(SUPER_ADMIN_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedSuperAdminPayload>(raw);
  return Boolean(parsed && parsed.role === 'super_admin');
}

export async function assertServerAdminSession(
  expectedShowroomId?: string
): Promise<{ ok: true; session: StaffSession | null; outsideHttpContext?: boolean } | { ok: false; error: string }> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, session: null, outsideHttpContext: true };
  }
  const session = await getServerAdminSession(expectedShowroomId);
  if (!session) {
    return { ok: false, error: 'Unauthorized: Owner PIN authentication required.' };
  }
  return { ok: true, session };
}

export async function assertServerSalesOrAdminSession(
  expectedShowroomId?: string
): Promise<{ ok: true; session: StaffSession | null; outsideHttpContext?: boolean } | { ok: false; error: string }> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, session: null, outsideHttpContext: true };
  }
  const adminSess = await getServerAdminSession(expectedShowroomId);
  if (adminSess) {
    return { ok: true, session: adminSess };
  }
  const salesSess = await getServerSalesSession(expectedShowroomId);
  if (salesSess) {
    return { ok: true, session: salesSess };
  }
  return { ok: false, error: 'Unauthorized: Please enter your 4-digit PIN to continue.' };
}

export async function assertServerSuperAdminSession(): Promise<
  { ok: true; outsideHttpContext?: boolean } | { ok: false; error: string }
> {
  const { cookieStore, outsideHttpContext } = await getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, outsideHttpContext: true };
  }
  if (!(await isServerSuperAdminAuthenticated())) {
    return { ok: false, error: 'Unauthorized: Super Admin authentication required.' };
  }
  return { ok: true };
}
