import { NextRequest, NextResponse } from 'next/server';
import { dbGetQuoteById, dbFindShowroomByExactId } from '@/lib/store/db';
import { generateQuotePdfBytes, formatQuoteToPdfPayload } from '@/lib/pdf/quote-pdf';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: 'Quote ID is required' }, { status: 400 });
  }

  const quote = await dbGetQuoteById(id);

  if (!quote) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
  }

  const showroom = quote.showroom_id
    ? await dbFindShowroomByExactId(quote.showroom_id)
    : null;
  if (!showroom) {
    return NextResponse.json({ error: 'Showroom workspace not found for quote.' }, { status: 404 });
  }

  try {
    const payload = formatQuoteToPdfPayload(quote, showroom);
    const pdfBytes = await generateQuotePdfBytes(payload);
    const shortRef = (quote.id || 'REF00000').slice(0, 8).toUpperCase();
    const filePrefix = (showroom.name || 'Showroom').replace(/[^a-zA-Z0-9]+/g, '_');

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filePrefix}_Quote_${shortRef}.pdf"`,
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
