import { NextResponse } from 'next/server';
import { dispatchDaily10pmWhatsAppReport } from '@/lib/whatsapp/twilio';
import { getServerAdminSession } from '@/lib/security/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get('authorization');
    const adminSession = await getServerAdminSession();

    if (cronSecret) {
      if (authHeader !== `Bearer ${cronSecret}` && !adminSession) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
    } else if (process.env.NODE_ENV === 'production' && !adminSession) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: CRON_SECRET or Owner session required.' },
        { status: 401 }
      );
    }

    const todayStr = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });

    // Dispatch 10:00 PM Daily Closing Summary via Twilio WhatsApp API (multi-tenant Supabase-backed)
    const dispatchResult = await dispatchDaily10pmWhatsAppReport();

    return NextResponse.json({
      success: dispatchResult.success,
      timestamp: '22:00:00 IST',
      date: todayStr,
      ownerPhone: dispatchResult.dispatchedTo || `+91 ${process.env.OWNER_WHATSAPP_NUMBER || '7676482481'}`,
      twilio: dispatchResult.result,
      dispatchedCount: dispatchResult.dispatchedCount ?? 1,
      reportMessage: dispatchResult.message,
      instructions:
        'This automated cron compiles and sends the 10:00 PM showroom closing summary directly to the owner WhatsApp via Twilio.',
    });
  } catch (error: any) {
    console.error('Error generating 10pm report:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to generate nightly summary' },
      { status: 500 }
    );
  }
}
