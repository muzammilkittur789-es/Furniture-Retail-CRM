import React from 'react';
import crypto from 'crypto';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dbGetAllShowrooms, dbTestSupabaseHealth } from '@/lib/store/db';
import { SuperAdminClient } from '@/components/super-admin/super-admin-client';
import { isServerSuperAdminAuthenticated } from '@/lib/security/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Console',
  robots: { index: false, follow: false },
};

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function SuperAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>;
}) {
  const { key } = await searchParams;
  const requiredGateKey = (process.env.SUPER_ADMIN_ACCESS_KEY || '').trim();
  const isAuthenticated = await isServerSuperAdminAuthenticated();

  if (requiredGateKey && !isAuthenticated) {
    if (!key || !safeEquals(key.trim(), requiredGateKey)) {
      notFound();
    }
  }

  const serverNowMs = Date.now();

  if (!isAuthenticated) {
    return (
      <SuperAdminClient
        initialShowrooms={[]}
        initialHealth={{ envConfigured: false, tablesReady: false, showroomCount: 0 }}
        initialUnlocked={false}
        gateKey={key?.trim() || ''}
        initialServerNowMs={serverNowMs}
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
      initialServerNowMs={serverNowMs}
    />
  );
}
