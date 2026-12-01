import React from 'react';
import { dbGetAllShowrooms, dbTestSupabaseHealth } from '@/lib/store/db';
import { SuperAdminClient } from '@/components/super-admin/super-admin-client';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const [showrooms, health] = await Promise.all([
    dbGetAllShowrooms(),
    dbTestSupabaseHealth(),
  ]);

  return <SuperAdminClient initialShowrooms={showrooms} initialHealth={health} />;
}
