import React from 'react';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import { dbFindShowroomByExactSlug, evaluateShowroomAccess } from '@/lib/store/db';
import { getServerAdminSession } from '@/lib/security/session';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const showroom = await dbFindShowroomByExactSlug(slug);
  if (!showroom) {
    return { title: 'Workspace Not Found' };
  }
  return {
    title: `Owner Dashboard | ${showroom.name}`,
    description: `Management portal for ${showroom.name} showroom owner.`,
    robots: { index: false, follow: false },
  };
}

export default async function ScopedAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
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

  const initialSession = await getServerAdminSession(showroom.id);
  return (
    <AdminShell
      key={showroom.id}
      showroom={showroom}
      initialSession={initialSession}
      daysRemaining={access.daysRemaining}
    >
      {children}
    </AdminShell>
  );
}
