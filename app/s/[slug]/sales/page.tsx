import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { SalesFloorClient } from '@/components/sales/sales-floor-client';
import {
  dbFindShowroomByExactSlug,
  dbGetAllProducts,
  dbGetAllFollowUps,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import {
  getServerAdminSession,
  getServerSalesSession,
  getServerOwnerHandoffSession,
} from '@/lib/security/session';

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
    title: `Sales Floor | ${showroom.name}`,
    robots: { index: false, follow: false },
  };
}

export default async function ScopedSalesFloorPage({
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

  const [serverAdminSession, serverSalesSession, ownerHandoffSession] = await Promise.all([
    getServerAdminSession(showroom.id),
    getServerSalesSession(showroom.id),
    getServerOwnerHandoffSession(showroom.id),
  ]);

  const ownerUnlockedFromAdmin = Boolean(
    serverAdminSession && ownerHandoffSession && serverAdminSession.id === ownerHandoffSession.id
  );
  const activeSession = ownerUnlockedFromAdmin
    ? serverAdminSession
    : serverSalesSession || serverAdminSession;

  const [allProducts, followUps] = await Promise.all([
    dbGetAllProducts(showroom.id),
    activeSession ? dbGetAllFollowUps(showroom.id) : Promise.resolve([]),
  ]);

  const products = allProducts.filter(
    (p) => p.is_active && (p.stock_quantity === undefined || p.stock_quantity > 0)
  );

  return (
    <SalesFloorClient
      key={showroom.id}
      initialProducts={products}
      initialFollowUps={followUps}
      showroom={showroom}
      initialStaffSession={activeSession}
      autoUnlockOwner={ownerUnlockedFromAdmin}
      isAdminOrigin={ownerUnlockedFromAdmin}
      daysRemaining={access.daysRemaining}
    />
  );
}
