import { NextRequest, NextResponse } from 'next/server';
import { getQuoteById } from '@/lib/store/showroom-store';
import { generateQuotePdfBytes, formatQuoteToPdfPayload } from '@/lib/pdf/quote-pdf';
import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  if (!id) {
    return NextResponse.json({ error: 'Quote ID is required' }, { status: 400 });
  }

  let quote: any = getQuoteById(id);

  if (!quote && isSupabaseConfigured()) {
    try {
      const supabase = createServerClient();
      const { data, error } = await supabase
        .from('quotes')
        .select(`
          *,
          staff:staff_id(name),
          quote_items(*, product:product_id(*))
        `)
        .eq('id', id)
        .single();
      if (!error && data) {
        quote = data;
      }
    } catch (e) {
      console.error('Error fetching quote for PDF:', e);
    }
  }

  if (!quote) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
  }

  try {
    const payload = formatQuoteToPdfPayload(quote);
    const pdfBytes = await generateQuotePdfBytes(payload);
    const shortRef = (quote.id || 'REF00000').slice(0, 8).toUpperCase();

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Alishan_Furnitures_Quote_${shortRef}.pdf"`,
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('Failed to generate quote PDF:', err);
    return NextResponse.json(
      { error: 'Failed to generate quote PDF', details: err?.message },
      { status: 500 }
    );
  }
}
