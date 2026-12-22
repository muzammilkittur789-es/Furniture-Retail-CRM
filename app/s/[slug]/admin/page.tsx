import React from 'react';
import { notFound } from 'next/navigation';
import {
  AdminDashboardClient,
  FullQuoteRecord,
} from '@/components/admin/admin-dashboard-client';
import {
  dbFindShowroomByExactSlug,
  dbGetAllStaff,
  dbGetAllQuotes,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function ScopedAdminDashboardPage({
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
  if (!adminSession) {
    return (
      <AdminDashboardClient
        quotes={[]}
        staffList={[]}
        showroom={showroom}
        ownerName={showroom.owner_name}
        daysRemaining={access.daysRemaining}
      />
    );
  }

  const [storeQuotes, staffList] = await Promise.all([
    dbGetAllQuotes(showroom.id),
    dbGetAllStaff(showroom.id),
  ]);

  // Never serialize plaintext staff PINs into dashboard RSC payload
  const sanitizedStaff = staffList.map((s) => ({ ...s, pin: '' }));

  const quotes: FullQuoteRecord[] = storeQuotes.map((q) => ({
    id: q.id,
    created_at: q.created_at,
    updated_at: q.updated_at,
    customer_name: q.customer_name || 'Walk-in Customer',
    customer_whatsapp: q.customer_whatsapp,
    subtotal: q.subtotal,
    final_price: q.final_price,
    status: q.status,
    staffName: q.staffName || q.staff?.name || 'Showroom Staff',
    itemsSummary: q.itemsSummary,
    itemsCount: q.itemsCount,
    orderNotes: q.order_notes,
    advanceDeposit: q.advance_deposit,
    discount_type: q.discount_type,
    discount_value: q.discount_value,
    items: q.items,
    quote_items:
      q.quote_items ||
      q.items.map((it) => ({
        id: it.id,
        price_at_time: it.price_at_time,
        product: {
          name: it.product.name,
          image_url: it.product.image_url,
        },
      })),
  }));

  return (
    <AdminDashboardClient
      quotes={quotes}
      staffList={sanitizedStaff}
      showroom={showroom}
      ownerName={adminSession.name}
      daysRemaining={access.daysRemaining}
    />
  );
}
