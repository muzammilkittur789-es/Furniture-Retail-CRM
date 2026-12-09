import React from 'react';
import { dbGetShowroomBySlug, evaluateShowroomAccess } from '@/lib/store/db';
import { ShowroomBrandingClient } from '@/components/admin/showroom-branding-client';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function AdminBrandingPage() {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const adminSession = await getServerAdminSession(showroom.id);
  if (!adminSession) {
    // AdminShell handles the PIN modal automatically
    return <ShowroomBrandingClient showroom={showroom} />;
  }

  return <ShowroomBrandingClient showroom={showroom} />;
}
