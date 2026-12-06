import { SalesFloorClient } from '@/components/sales/sales-floor-client';
import {
  dbGetShowroomBySlug,
  dbGetAllProducts,
  dbGetAllFollowUps,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession, getServerSalesSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function SalesFloorPage({
  searchParams,
}: {
  searchParams?: { from?: string };
}) {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const serverAdminSession = getServerAdminSession(showroom.id);
  const serverSalesSession = getServerSalesSession(showroom.id);
  const fromAdmin = searchParams?.from === 'admin' && Boolean(serverAdminSession);
  const activeSession = fromAdmin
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
      initialProducts={products}
      initialFollowUps={followUps}
      showroom={showroom}
      initialStaffSession={activeSession}
      isAdminOrigin={fromAdmin}
    />
  );
}
