import { SalesFloorClient } from '@/components/sales/sales-floor-client';
import {
  dbGetShowroomBySlug,
  dbGetAllProducts,
  dbGetAllFollowUps,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';

export const dynamic = 'force-dynamic';

export default async function SalesFloorPage() {
  const showroom = await dbGetShowroomBySlug();
  const access = evaluateShowroomAccess(showroom);
  if (!access.isAllowed) {
    return <SubscriptionLockScreen showroom={showroom} reason={access.reason} />;
  }

  const [allProducts, followUps] = await Promise.all([
    dbGetAllProducts(showroom.id),
    dbGetAllFollowUps(showroom.id),
  ]);

  const products = allProducts.filter(
    (p) => p.is_active && (p.stock_quantity === undefined || p.stock_quantity > 0)
  );

  return (
    <SalesFloorClient
      initialProducts={products}
      initialFollowUps={followUps}
      showroom={showroom}
    />
  );
}
