import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SHOWROOM_COOKIE_NAME, dbFindShowroomByExactSlug } from '@/lib/store/db';
import { PrivateAccessScreen } from '@/components/common/private-access-screen';

export const dynamic = 'force-dynamic';

export default async function LegacyAdminProductsRedirectPage() {
  const cookieStore = await cookies();
  const slug = cookieStore.get(SHOWROOM_COOKIE_NAME)?.value?.trim().toLowerCase();
  const showroom = slug ? await dbFindShowroomByExactSlug(slug) : null;
  if (!showroom) return <PrivateAccessScreen />;
  redirect(`/s/${encodeURIComponent(showroom.slug)}/admin/products`);
}
