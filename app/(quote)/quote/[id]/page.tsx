import { notFound } from 'next/navigation';
import { QuoteDocument, PopulatedQuote } from '@/components/quote/quote-document';
import { Metadata } from 'next';
import { dbGetQuoteById, dbFindShowroomByExactId } from '@/lib/store/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface QuotePageProps {
  params: Promise<{
    id: string;
  }>;
}

export async function generateMetadata({
  params,
}: QuotePageProps): Promise<Metadata> {
  const { id } = await params;
  const shortId = id ? id.slice(0, 8).toUpperCase() : '';
  const stored = id ? await dbGetQuoteById(id) : null;
  const showroom = stored?.showroom_id
    ? await dbFindShowroomByExactId(stored.showroom_id)
    : null;
  return {
    title: showroom ? `Official Quote #${shortId} | ${showroom.name}` : 'Quote Not Found',
    description: 'Personalized furniture quotation and specifications.',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

export default async function CustomerQuotePage({ params }: QuotePageProps) {
  const { id } = await params;

  if (!id) {
    notFound();
  }

  const stored = await dbGetQuoteById(id);

  if (!stored) {
    notFound();
  }

  const showroom = stored.showroom_id
    ? await dbFindShowroomByExactId(stored.showroom_id)
    : null;
  if (!showroom) {
    notFound();
  }

  const maskedLast4 = stored.customer_whatsapp ? stored.customer_whatsapp.slice(-4) : '';

  const formattedQuote: PopulatedQuote = {
    id: stored.id,
    customer_name: stored.customer_name,
    // Never expose raw customer WhatsApp digits in public unauthenticated HTML
    customer_whatsapp: maskedLast4 ? `••••${maskedLast4}` : '',
    order_notes: stored.order_notes,
    advance_deposit: stored.advance_deposit,
    subtotal: stored.subtotal,
    discount_type: stored.discount_type || 'percentage',
    discount_value: stored.discount_value || 0,
    final_price: stored.final_price,
    status: stored.status,
    created_at: stored.created_at,
    staff:
      stored.staff ||
      (stored.staffName ? { id: 'staff-id', name: stored.staffName, role: 'sales' } : null),
    items: (stored.items && stored.items.length > 0 ? stored.items : stored.quote_items || []).map(
      (item: any, idx: number) => ({
        id: item.id || `item-${idx}`,
        price_at_time: Number(item.price_at_time || 0),
        quantity: item.quantity || 1,
        product: {
          id: item.product?.id || `prod-${idx}`,
          name: item.product?.name || 'Furniture Item',
          material: item.product?.material || 'Premium Solid Wood & Luxury Finish',
          dimensions: item.product?.dimensions || 'Standard Dimensions',
          more_info: item.product?.more_info,
          image_url:
            item.product?.image_url ||
            'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80',
        },
      })
    ),
  };

  return (
    <div className="min-h-screen bg-slate-100/80 py-4 sm:py-8 px-2.5 sm:px-6 flex flex-col justify-between print:p-0 print:bg-white">
      <main className="flex-1 flex items-center justify-center">
        <QuoteDocument quote={formattedQuote} showroom={showroom} />
      </main>

      <footer className="text-center py-4 sm:py-6 text-xs text-slate-400 no-print font-normal flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3">
        <span>© {new Date().getFullYear()} {showroom.name}</span>
        <span className="hidden sm:inline">•</span>
        <span>Showroom Estimate (Not a GST Tax Invoice) • Valid 7 days</span>
        <span className="hidden sm:inline">•</span>
        <a href="/privacy" className="underline underline-offset-2 hover:text-slate-600">
          Privacy Policy
        </a>
      </footer>
    </div>
  );
}
