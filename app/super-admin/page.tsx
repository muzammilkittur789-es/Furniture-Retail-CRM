import React from 'react';
import { dbGetAllShowrooms, dbTestSupabaseHealth } from '@/lib/store/db';
import { SuperAdminClient } from '@/components/super-admin/super-admin-client';
import { isServerSuperAdminAuthenticated } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const isAuthenticated = await isServerSuperAdminAuthenticated();

  if (!isAuthenticated) {
    return (
      <SuperAdminClient
        initialShowrooms={[]}
        initialHealth={{ envConfigured: false, tablesReady: false, showroomCount: 0 }}
        initialUnlocked={false}
      />
    );
  }

  const [showrooms, health] = await Promise.all([
    dbGetAllShowrooms(),
    dbTestSupabaseHealth(),
  ]);

  return (
    <SuperAdminClient
      initialShowrooms={showrooms}
      initialHealth={health}
      initialUnlocked={true}
    />
  );
}
