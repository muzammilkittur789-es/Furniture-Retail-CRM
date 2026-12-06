import React from 'react';
import { Metadata } from 'next';
import { AdminShell } from '@/components/admin/admin-shell';
import { dbGetShowroomBySlug, evaluateShowroomAccess } from '@/lib/store/db';
import { getServerAdminSession } from '@/lib/security/session';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const showroom = await dbGetShowroomBySlug();
  return {
    title: `Owner Dashboard | ${showroom.name}`,
    description: `Management portal for ${showroom.name} showroom owner.`,
  };
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const initialSession = await getServerAdminSession(showroom.id);
  return (
    <AdminShell
      showroom={showroom}
      initialSession={initialSession}
      daysRemaining={access.daysRemaining}
    >
      {children}
    </AdminShell>
  );
}
