import { NextRequest, NextResponse } from 'next/server';
import { SHOWROOM_COOKIE_NAME } from '@/lib/store/db';

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug') || 'alishan';
  const cleanSlug = slug.trim().toLowerCase() || 'alishan';
  const redirectTarget = request.nextUrl.searchParams.get('redirect');

  const response = redirectTarget
    ? NextResponse.redirect(new URL(redirectTarget, request.url))
    : NextResponse.json({ success: true, slug: cleanSlug });

  response.cookies.set(SHOWROOM_COOKIE_NAME, cleanSlug, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });

  return response;
}
