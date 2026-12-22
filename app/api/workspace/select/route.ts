import { NextRequest, NextResponse } from 'next/server';
import { SHOWROOM_COOKIE_NAME, dbFindShowroomByExactSlug } from '@/lib/store/db';
import {
  ADMIN_SESSION_COOKIE,
  SALES_SESSION_COOKIE,
  OWNER_HANDOFF_COOKIE,
  getAdminCookieName,
  getSalesCookieName,
  getOwnerHandoffCookieName,
} from '@/lib/security/session';

function toScopedRedirectPath(slug: string, redirectTarget: string | null): string | null {
  if (!redirectTarget || !redirectTarget.startsWith('/') || redirectTarget.startsWith('//')) {
    return null;
  }
  const encodedSlug = encodeURIComponent(slug);
  if (redirectTarget === '/admin' || redirectTarget === '/admin/') {
    return `/s/${encodedSlug}/admin`;
  }
  if (redirectTarget.startsWith('/admin/')) {
    return `/s/${encodedSlug}${redirectTarget}`;
  }
  if (redirectTarget === '/sales' || redirectTarget === '/sales/') {
    return `/s/${encodedSlug}/sales`;
  }
  return redirectTarget;
}

export async function GET(request: NextRequest) {
  const rawSlug = request.nextUrl.searchParams.get('slug') || '';
  const cleanSlug = rawSlug.trim().toLowerCase();
  if (!cleanSlug) {
    return NextResponse.json({ success: false, error: 'Missing showroom workspace slug.' }, { status: 400 });
  }

  const validShowroom = await dbFindShowroomByExactSlug(cleanSlug);
  if (!validShowroom) {
    return NextResponse.json({ success: false, error: 'Showroom workspace not found.' }, { status: 404 });
  }

  const redirectTarget = request.nextUrl.searchParams.get('redirect');
  const safeRedirect = toScopedRedirectPath(validShowroom.slug, redirectTarget);
  const requireFreshPin = request.nextUrl.searchParams.get('fresh') === '1';

  const response = safeRedirect
    ? NextResponse.redirect(new URL(safeRedirect, request.url))
    : NextResponse.json({ success: true, slug: validShowroom.slug });

  response.cookies.set(SHOWROOM_COOKIE_NAME, validShowroom.slug, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });

  // Permanently clear legacy unscoped cookies so old browser sessions can never cross showrooms
  const expireOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  };
  response.cookies.set(ADMIN_SESSION_COOKIE, '', expireOpts);
  response.cookies.set(SALES_SESSION_COOKIE, '', expireOpts);
  response.cookies.set(OWNER_HANDOFF_COOKIE, '', expireOpts);

  if (requireFreshPin) {
    response.cookies.set(getAdminCookieName(validShowroom.id), '', expireOpts);
    response.cookies.set(getSalesCookieName(validShowroom.id), '', expireOpts);
    response.cookies.set(getOwnerHandoffCookieName(validShowroom.id), '', expireOpts);
  }

  return response;
}
