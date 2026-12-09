import { NextRequest, NextResponse } from 'next/server';
import { SHOWROOM_COOKIE_NAME, dbFindShowroomByExactSlug } from '@/lib/store/db';
import { ADMIN_SESSION_COOKIE, SALES_SESSION_COOKIE } from '@/lib/security/session';

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug') || 'alishan';
  const cleanSlug = slug.trim().toLowerCase() || 'alishan';

  const validShowroom = await dbFindShowroomByExactSlug(cleanSlug);
  if (!validShowroom) {
    return NextResponse.json({ success: false, error: 'Showroom workspace not found.' }, { status: 404 });
  }

  const redirectTarget = request.nextUrl.searchParams.get('redirect');
  const safeRedirect =
    redirectTarget && redirectTarget.startsWith('/') && !redirectTarget.startsWith('//')
      ? redirectTarget
      : null;
  const requireFreshPin = request.nextUrl.searchParams.get('fresh') === '1';

  const response = safeRedirect
    ? NextResponse.redirect(new URL(safeRedirect, request.url))
    : NextResponse.json({ success: true, slug: cleanSlug });

  response.cookies.set(SHOWROOM_COOKIE_NAME, cleanSlug, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });

  if (requireFreshPin) {
    response.cookies.set(ADMIN_SESSION_COOKIE, '', { path: '/', maxAge: 0 });
    response.cookies.set(SALES_SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  }

  return response;
}
