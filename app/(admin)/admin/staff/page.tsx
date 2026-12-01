import React from 'react';
import { dbGetShowroomBySlug, dbGetAllStaff, evaluateShowroomAccess } from '@/lib/store/db';
import { StaffCredentialsClient } from '@/components/admin/staff-credentials-client';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';

export const dynamic = 'force-dynamic';

export default async function AdminStaffPage() {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const staffList = await dbGetAllStaff(showroom.id);

  return <StaffCredentialsClient initialStaff={staffList} />;
}
