import React from 'react';
import { dbGetShowroomBySlug, dbGetAllStaff, evaluateShowroomAccess } from '@/lib/store/db';
import { StaffCredentialsClient } from '@/components/admin/staff-credentials-client';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage() {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const adminSession = getServerAdminSession(showroom.id);
  const staffList = adminSession ? await dbGetAllStaff(showroom.id) : [];

  return <StaffCredentialsClient initialStaff={staffList} showroom={showroom} />;
}
