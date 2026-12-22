import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SHOWROOM_COOKIE_NAME, dbFindShowroomByExactSlug } from '@/lib/store/db';
import {
  getServerAdminSession,
  createOwnerHandoffToken,
  getOwnerHandoffCookieName,
} from '@/lib/security/session';

export const dynamic = 'force-dynamic';

/**
 * Allows an already-authenticated Showroom Owner inside /s/[slug]/admin to open /s/[slug]/sales
 * directly via the "Open Sales Screen" button without entering their PIN a second time.
 * Strictly isolated per showroomId so owners can never hop across showrooms.
 */
export async function GET(request: NextRequest) {
  const querySlug = request.nextUrl.searchParams.get('slug')?.trim().toLowerCase();
  const cookieStore = await cookies();
  const slug = querySlug || cookieStore.get(SHOWROOM_COOKIE_NAME)?.value?.trim().toLowerCase();

  if (!slug) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  const showroom = await dbFindShowroomByExactSlug(slug);
  if (!showroom) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  const salesUrl = new URL(`/s/${encodeURIComponent(showroom.slug)}/sales`, request.url);
  const adminSession = await getServerAdminSession(showroom.id);

  if (!adminSession) {
    return NextResponse.redirect(salesUrl);
  }

  const handoffToken = createOwnerHandoffToken(adminSession, showroom.id);
  const response = NextResponse.redirect(salesUrl);
  response.cookies.set(getOwnerHandoffCookieName(showroom.id), handoffToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 20,
  });

  return response;
}
