import React from 'react';
import { notFound } from 'next/navigation';
import { dbFindShowroomByExactSlug, dbGetAllStaff, evaluateShowroomAccess } from '@/lib/store/db';
import { StaffCredentialsClient } from '@/components/admin/staff-credentials-client';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function ScopedAdminStaffPage({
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

  const adminSession = await getServerAdminSession(showroom.id);
  const rawStaffList = adminSession ? await dbGetAllStaff(showroom.id) : [];
  const staffList = rawStaffList.map((s) => ({ ...s, pin: '••••' }));

  return <StaffCredentialsClient initialStaff={staffList} showroom={showroom} />;
}
