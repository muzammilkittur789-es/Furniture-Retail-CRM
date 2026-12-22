import React from 'react';
import { notFound } from 'next/navigation';
import { ProductStockTable } from '@/components/admin/product-stock-table';
import { dbFindShowroomByExactSlug, dbGetAllProducts, evaluateShowroomAccess } from '@/lib/store/db';
import { SubscriptionLockScreen } from '@/components/common/subscription-lock-screen';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export default async function ScopedAdminProductsPage({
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
  const products = adminSession ? await dbGetAllProducts(showroom.id) : [];

  return (
    <div className="space-y-6 sm:space-y-8">
      <div>
        <span className="text-[10px] uppercase tracking-[0.25em] text-indigo-600 font-bold block mb-1">
          {showroom.name} • Stock
        </span>
        <h1 className="text-2xl sm:text-4xl font-display font-extrabold tracking-tight text-slate-900">
          Furniture Stock List
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 font-normal">
          Live showroom inventory. Status updates automatically to <strong className="text-orange-700">Sold</strong> when sales staff close deals and stock reaches zero.
        </p>
      </div>

      <ProductStockTable initialProducts={products} showroom={showroom} />
    </div>
  );
}
