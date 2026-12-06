import { SalesFloorClient } from '@/components/sales/sales-floor-client';
import {
  dbGetShowroomBySlug,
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

export default async function SalesFloorPage() {
  const showroom = await dbGetShowroomBySlug();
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
