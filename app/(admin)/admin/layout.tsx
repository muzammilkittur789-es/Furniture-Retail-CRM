import React from 'react';
import { Metadata } from 'next';
import { AdminShell } from '@/components/admin/admin-shell';
import { dbGetShowroomBySlug } from '@/lib/store/db';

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
  return <AdminShell showroom={showroom}>{children}</AdminShell>;
}
