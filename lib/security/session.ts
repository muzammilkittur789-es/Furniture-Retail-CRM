import crypto from 'crypto';
import type { StaffSession } from '@/lib/types/database';

export const ADMIN_SESSION_COOKIE = 'showroom_admin_session';
export const SALES_SESSION_COOKIE = 'showroom_sales_session';
export const SUPER_ADMIN_SESSION_COOKIE = 'showroom_super_admin_session';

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

function getSessionSecret(): string {
  return (
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.CRON_SECRET ||
    `showroomos-local-${process.env.SUPER_ADMIN_PIN || '7860'}`
  ).trim();
}

function signPayload(payload: object): string {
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

function getRequestCookieStore(): { cookieStore: any | null; outsideHttpContext: boolean } {
  try {
    const { cookies } = require('next/headers');
    const store = cookies();
    // Accessing .get checks if we are genuinely inside an active Next.js request scope
    store.get(ADMIN_SESSION_COOKIE);
    return { cookieStore: store, outsideHttpContext: false };
  } catch {
    return { cookieStore: null, outsideHttpContext: true };
  }
}

function writeHttpCookie(name: string, value: string, maxAge?: number) {
  const { cookieStore } = getRequestCookieStore();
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
    // Setting cookies is ignored in read-only Server Component render contexts
  }
}

export function setAdminSessionCookie(staff: StaffSession, showroomId: string) {
  const payload: SignedAdminPayload = {
    id: staff.id,
    name: staff.name,
    role: 'admin',
    showroomId,
    exp: Date.now() + DEFAULT_TTL_SECONDS * 1000,
  };
  // Omit maxAge -> browser session cookie (clears when browser closes)
  writeHttpCookie(ADMIN_SESSION_COOKIE, signPayload(payload));
}

export function setSalesSessionCookie(staff: StaffSession, showroomId: string) {
  const payload: SignedSalesPayload = {
    id: staff.id,
    name: staff.name,
    role: staff.role,
    showroomId,
    exp: Date.now() + DEFAULT_TTL_SECONDS * 1000,
  };
  // Omit maxAge -> browser session cookie (clears when browser closes)
  writeHttpCookie(SALES_SESSION_COOKIE, signPayload(payload));
}

export function setSuperAdminSessionCookie() {
  const payload: SignedSuperAdminPayload = {
    role: 'super_admin',
    exp: Date.now() + 60 * 60 * 12 * 1000, // 12 hours
  };
  writeHttpCookie(SUPER_ADMIN_SESSION_COOKIE, signPayload(payload), 60 * 60 * 12);
}

export function clearAdminSessionCookie() {
  writeHttpCookie(ADMIN_SESSION_COOKIE, '', 0);
}

export function clearSalesSessionCookie() {
  writeHttpCookie(SALES_SESSION_COOKIE, '', 0);
}

export function clearSuperAdminSessionCookie() {
  writeHttpCookie(SUPER_ADMIN_SESSION_COOKIE, '', 0);
}

export function getServerAdminSession(expectedShowroomId?: string): StaffSession | null {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedAdminPayload>(raw);
  if (!parsed || parsed.role !== 'admin') return null;
  if (expectedShowroomId && parsed.showroomId !== expectedShowroomId) return null;
  return { id: parsed.id, name: parsed.name, role: 'admin' };
}

export function getServerSalesSession(expectedShowroomId?: string): StaffSession | null {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return null;
  const raw = cookieStore.get(SALES_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedSalesPayload>(raw);
  if (!parsed) return null;
  if (expectedShowroomId && parsed.showroomId !== expectedShowroomId) return null;
  return { id: parsed.id, name: parsed.name, role: parsed.role };
}

export function isServerSuperAdminAuthenticated(): boolean {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) return false;
  const raw = cookieStore.get(SUPER_ADMIN_SESSION_COOKIE)?.value;
  const parsed = verifyToken<SignedSuperAdminPayload>(raw);
  return Boolean(parsed && parsed.role === 'super_admin');
}

export function assertServerAdminSession(
  expectedShowroomId?: string
): { ok: true; session: StaffSession | null; outsideHttpContext?: boolean } | { ok: false; error: string } {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, session: null, outsideHttpContext: true };
  }
  const session = getServerAdminSession(expectedShowroomId);
  if (!session) {
    return { ok: false, error: 'Unauthorized: Owner PIN authentication required.' };
  }
  return { ok: true, session };
}

export function assertServerSalesOrAdminSession(
  expectedShowroomId?: string
): { ok: true; session: StaffSession | null; outsideHttpContext?: boolean } | { ok: false; error: string } {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, session: null, outsideHttpContext: true };
  }
  const adminSess = getServerAdminSession(expectedShowroomId);
  if (adminSess) {
    return { ok: true, session: adminSess };
  }
  const salesSess = getServerSalesSession(expectedShowroomId);
  if (salesSess) {
    return { ok: true, session: salesSess };
  }
  return { ok: false, error: 'Unauthorized: Please enter your 4-digit PIN to continue.' };
}

export function assertServerSuperAdminSession():
  | { ok: true; outsideHttpContext?: boolean }
  | { ok: false; error: string } {
  const { cookieStore, outsideHttpContext } = getRequestCookieStore();
  if (outsideHttpContext || !cookieStore) {
    return { ok: true, outsideHttpContext: true };
  }
  if (!isServerSuperAdminAuthenticated()) {
    return { ok: false, error: 'Unauthorized: Super Admin authentication required.' };
  }
  return { ok: true };
}
