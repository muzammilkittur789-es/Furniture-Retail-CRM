import { NextRequest, NextResponse } from 'next/server';
import { dbGetShowroomBySlug } from '@/lib/store/db';
import {
  getServerAdminSession,
  createOwnerHandoffToken,
  OWNER_HANDOFF_COOKIE,
} from '@/lib/security/session';

export const dynamic = 'force-dynamic';

/**
 * Allows an already-authenticated Showroom Owner inside /admin to open /sales directly
 * via the "Open Sales Screen" button without entering their PIN a second time.
 */
export async function GET(request: NextRequest) {
  const showroom = await dbGetShowroomBySlug();
  const adminSession = await getServerAdminSession(showroom.id);

  if (!adminSession) {
    return NextResponse.redirect(new URL('/sales', request.url));
  }

  const handoffToken = createOwnerHandoffToken(adminSession, showroom.id);
  const response = NextResponse.redirect(new URL('/sales', request.url));
  response.cookies.set(OWNER_HANDOFF_COOKIE, handoffToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 20,
  });

  return response;
}
