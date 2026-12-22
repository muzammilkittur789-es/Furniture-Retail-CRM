import React from 'react';
import { notFound } from 'next/navigation';
import { dbFindShowroomByExactSlug, evaluateShowroomAccess } from '@/lib/store/db';
import { ShowroomBrandingClient } from '@/components/admin/showroom-branding-client';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function ScopedAdminBrandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const showroom = await dbFindShowroomByExactSlug(slug);
  if (!showroom) {
    notFound();
  }

  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  await getServerAdminSession(showroom.id);
  return <ShowroomBrandingClient showroom={showroom} />;
}
