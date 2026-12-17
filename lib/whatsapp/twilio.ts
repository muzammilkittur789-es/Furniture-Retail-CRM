import {
  dbGetAllQuotes,
  dbGetAllFollowUps,
  dbGetAllStaff,
  dbGetAllProducts,
  dbGetAllShowrooms,
  dbGetShowroomBySlug,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import type { ShowroomConfig } from '@/lib/types/database';
import { formatINR } from '@/lib/utils';
import { isZkEncrypted } from '@/lib/security/zk-crypto';
import { DAY_MS, IST_OFFSET_MS, getIstDayIndex } from '@/lib/subscription/dates';

export interface TwilioSendResult {
  success: boolean;
  sid?: string;
  error?: string;
  dispatchedTo?: string;
  simulated?: boolean;
}

/**
 * Formats a phone number into Twilio WhatsApp E.164 format (e.g. whatsapp:+917676482481)
 */
export function formatTwilioWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    return `whatsapp:+${digits}`;
  }
  if (digits.length === 10) {
    return `whatsapp:+91${digits}`;
  }
  return `whatsapp:+${digits}`;
}

export function getActiveWhatsAppProvider(): 'twilio' | 'meta' {
  const explicit = (process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'meta') return 'meta';
  if (explicit === 'twilio') return 'twilio';

  const hasMeta = Boolean(
    process.env.META_WHATSAPP_TOKEN?.trim() && process.env.META_PHONE_NUMBER_ID?.trim()
  );
  const hasTwilio = Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim()
  );
  if (hasMeta && !hasTwilio) return 'meta';

  return 'twilio';
}

export function sanitizeMetaParam(val: string, maxLen: number = 1000): string {
  return (val || '')
    .replace(/\r/g, '')
    .replace(/\n{2,}/g, ' | ')
    .replace(/\n/g, ' • ')
    .replace(/\t+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, maxLen) || '-';
}

/**
 * Meta WhatsApp Cloud API (Official Graph v21.0) sender for zero-markup scale.
 * Activate cleanly by setting WHATSAPP_PROVIDER=meta, META_WHATSAPP_TOKEN, and META_PHONE_NUMBER_ID.
 */
export async function sendMetaWhatsAppMessage({
  to,
  message,
  templateParams,
}: {
  to: string;
  message: string;
  templateParams?: string[];
}): Promise<TwilioSendResult> {
  const token = process.env.META_WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.META_PHONE_NUMBER_ID?.trim();
  const cleanRecipient = formatTwilioWhatsAppNumber(to).replace(/^whatsapp:\+?/, '');

  if (!token || !phoneNumberId) {
    console.warn(
      '⚠️ Meta WhatsApp Cloud API selected (WHATSAPP_PROVIDER=meta), but META_WHATSAPP_TOKEN / META_PHONE_NUMBER_ID missing. Simulating dispatch.'
    );
    return {
      success: true,
      simulated: true,
      dispatchedTo: `whatsapp:+${cleanRecipient}`,
      error: 'Meta WhatsApp credentials not configured in environment. Operating in simulation mode.',
    };
  }

  try {
    const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
    const metaTemplateName = process.env.META_WHATSAPP_TEMPLATE_NAME?.trim();
    const metaTemplateLang = process.env.META_WHATSAPP_TEMPLATE_LANG?.trim() || 'en';
    const rawParamCount = process.env.META_WHATSAPP_TEMPLATE_PARAMS?.trim();
    const compactTemplateBody = sanitizeMetaParam(message, 1000);

    let requestBody: Record<string, any>;
    if (metaTemplateName) {
      const paramCount =
        rawParamCount !== undefined
          ? parseInt(rawParamCount, 10)
          : metaTemplateName === 'hello_world'
          ? 0
          : 1;

      const templateObj: Record<string, any> = {
        name: metaTemplateName,
        language: {
          code: metaTemplateName === 'hello_world' && !process.env.META_WHATSAPP_TEMPLATE_LANG
            ? 'en_US'
            : metaTemplateLang,
        },
      };

      if (paramCount === 0) {
        // Built-in hello_world or static templates take zero body parameters
      } else if (paramCount >= 6 && templateParams && templateParams.length >= 6) {
        templateObj.components = [
          {
            type: 'body',
            parameters: templateParams.slice(0, 6).map((p) => ({
              type: 'text',
              text: sanitizeMetaParam(p, 200),
            })),
          },
        ];
      } else {
        templateObj.components = [
          {
            type: 'body',
            parameters: [{ type: 'text', text: compactTemplateBody }],
          },
        ];
      }

      requestBody = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanRecipient,
        type: 'template',
        template: templateObj,
      };
    } else {
      requestBody = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanRecipient,
        type: 'text',
        text: {
          preview_url: false,
          body: message,
        },
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json();
    if (!response.ok) {
      const code = data?.error?.code;
      const hint =
        code === 131047
          ? ' (24h customer reply window closed — set META_WHATSAPP_TEMPLATE_NAME to an approved Utility template.)'
          : code === 190
          ? ' (Meta access token expired/invalid — generate a Permanent System User Token in Meta Business Settings.)'
          : code === 132000
          ? ' (Template parameter count mismatch — check META_WHATSAPP_TEMPLATE_PARAMS=0, 1, or 6.)'
          : '';
      return {
        success: false,
        error: (data?.error?.message || `Meta WhatsApp API error (${response.status})`) + hint,
        dispatchedTo: `whatsapp:+${cleanRecipient}`,
      };
    }

    return {
      success: true,
      sid: data?.messages?.[0]?.id,
      dispatchedTo: `whatsapp:+${cleanRecipient}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error connecting to Meta WhatsApp Cloud API',
      dispatchedTo: `whatsapp:+${cleanRecipient}`,
    };
  }
}

/**
 * Sends a WhatsApp message using the active provider (Meta Cloud API when configured or WHATSAPP_PROVIDER=meta, otherwise Twilio).
 * Uses native fetch with zero external npm dependencies.
 */
export async function sendTwilioWhatsAppMessage({
  to,
  message,
  templateParams,
}: {
  to: string;
  message: string;
  templateParams?: string[];
}): Promise<TwilioSendResult> {
  if (getActiveWhatsAppProvider() === 'meta') {
    return sendMetaWhatsAppMessage({ to, message, templateParams });
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  // Default to official Twilio WhatsApp Sandbox number (+14155238886)
  const fromNumber = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886';

  const recipient = formatTwilioWhatsAppNumber(to);

  // If Twilio credentials are not yet configured in .env.local, simulate dispatch with full logging
  if (!accountSid || !authToken) {
    console.warn(
      '⚠️ Twilio credentials (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN) not detected in environment. Simulating 10 PM WhatsApp dispatch.'
    );
    return {
      success: true,
      simulated: true,
      dispatchedTo: recipient,
      error: 'Twilio credentials not configured in environment. Operating in demo/simulation mode.',
    };
  }

  try {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    const twilioTemplateSid = process.env.TWILIO_WHATSAPP_TEMPLATE_SID?.trim();

    const params = new URLSearchParams();
    params.append('From', fromNumber.startsWith('whatsapp:') ? fromNumber : `whatsapp:${fromNumber}`);
    params.append('To', recipient);
    if (twilioTemplateSid) {
      params.append('ContentSid', twilioTemplateSid);
      params.append(
        'ContentVariables',
        JSON.stringify({ '1': message.slice(0, 1020) })
      );
    } else {
      params.append('Body', message);
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ Twilio WhatsApp API Error:', data);
      const hint24h =
        data?.code === 63016
          ? ' (24h WhatsApp session expired — configure TWILIO_WHATSAPP_TEMPLATE_SID for automated nightly templates.)'
          : '';
      return {
        success: false,
        error: (data.message || `Twilio error code: ${data.code}`) + hint24h,
        dispatchedTo: recipient,
      };
    }

    return {
      success: true,
      sid: data.sid,
      dispatchedTo: recipient,
    };
  } catch (err: any) {
    console.error('❌ Exception during Twilio WhatsApp dispatch:', err);
    return {
      success: false,
      error: err.message || 'Network error connecting to Twilio API',
      dispatchedTo: recipient,
    };
  }
}

/**
 * Compiles dynamic 10:00 PM Daily Closing Report from live showroom data (Supabase-backed)
 */
export async function compileDaily10pmClosingReport(showroomInput?: ShowroomConfig): Promise<{
  message: string;
  templateParams: string[];
  showroom: ShowroomConfig;
  summary: {
    todayRevenue: number;
    pendingAmount: number;
    totalQuotesCount: number;
    priorityCallsCount: number;
  };
}> {
  const showroom = showroomInput || (await dbGetShowroomBySlug());
  const nowMs = Date.now();
  const today = new Date(nowMs);
  // Anchor report window strictly to 12:00 AM -> 11:59:59 PM IST regardless of Vercel UTC server clock
  const todayStart = getIstDayIndex(nowMs) * DAY_MS - IST_OFFSET_MS;
  const todayEnd = todayStart + DAY_MS;

  const todayStr = today.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const [quotes, followUps, staff, products] = await Promise.all([
    dbGetAllQuotes(showroom.id),
    dbGetAllFollowUps(showroom.id),
    dbGetAllStaff(showroom.id),
    dbGetAllProducts(showroom.id),
  ]);

  // 1. Identify today's quotes & closed sales (strictly today's shift, zero stale fallback)
  const todayQuotes = quotes.filter((q) => {
    const cTime = new Date(q.created_at).getTime();
    const uTime = q.updated_at ? new Date(q.updated_at).getTime() : 0;
    const qTime = Math.max(cTime, uTime);
    return qTime >= todayStart && qTime < todayEnd;
  });

  const closedQuotes = todayQuotes.filter((q) => q.status === 'closed');
  const pendingQuotesToday = todayQuotes.filter((q) => q.status === 'pending');
  const allPendingQuotes = quotes.filter((q) => q.status === 'pending');

  const todayRevenue = closedQuotes.reduce((acc, q) => acc + (q.final_price || 0), 0);
  const totalPendingPipeline = allPendingQuotes.reduce((acc, q) => acc + (q.final_price || 0), 0);

  const advanceCollected =
    closedQuotes.reduce((acc, q) => acc + (q.advance_deposit || 0), 0) +
    pendingQuotesToday.reduce((acc, q) => acc + (q.advance_deposit || 0), 0);

  const totalUnitsSold = closedQuotes.reduce(
    (acc, q) => acc + (q.itemsCount || q.quote_items?.length || 1),
    0
  );

  // 2. Which Pieces Were Cleared / Sold Today
  const soldPiecesDetails: string[] = [];
  if (closedQuotes.length > 0) {
    closedQuotes.forEach((q, idx) => {
      const rep = q.staffName || q.staff?.name || 'Sales Staff';
      const safeName = isZkEncrypted(q.customer_name)
        ? 'Confidential Client (E2EE)'
        : q.customer_name;
      const safePhone = isZkEncrypted(q.customer_whatsapp)
        ? 'Protected'
        : q.customer_whatsapp
        ? `+91 ${q.customer_whatsapp}`
        : 'Walk-In Customer';
      const customer = safeName || safePhone;
      soldPiecesDetails.push(
        `${idx + 1}. *${q.itemsSummary}*\n   └ ${formatINR(q.final_price)} • ${customer} • Sold by ${rep}`
      );
    });
  } else {
    soldPiecesDetails.push(`• No showroom pieces marked sold today`);
  }

  // 3. Sales Team Performance Leaderboard
  const staffPerfMap: Record<
    string,
    { name: string; closedCount: number; closedRevenue: number; pendingCount: number; pendingRevenue: number }
  > = {};

  for (const s of staff) {
    staffPerfMap[s.name] = {
      name: s.name,
      closedCount: 0,
      closedRevenue: 0,
      pendingCount: 0,
      pendingRevenue: 0,
    };
  }

  for (const q of todayQuotes) {
    const sName = q.staffName || q.staff?.name;
    if (sName && staffPerfMap[sName]) {
      if (q.status === 'closed') {
        staffPerfMap[sName].closedCount++;
        staffPerfMap[sName].closedRevenue += q.final_price;
      } else if (q.status === 'pending') {
        staffPerfMap[sName].pendingCount++;
        staffPerfMap[sName].pendingRevenue += q.final_price;
      }
    }
  }

  const staffEntries = Object.values(staffPerfMap).filter(
    (e) => e.closedCount > 0 || e.pendingCount > 0
  );

  staffEntries.sort(
    (a, b) => b.closedRevenue - a.closedRevenue || b.pendingRevenue - a.pendingRevenue
  );

  const staffPerformanceDetails: string[] = [];
  if (staffEntries.length > 0) {
    staffEntries.forEach((entry, idx) => {
      const medal = idx === 0 && entry.closedRevenue > 0 ? '🏆' : '⭐';
      const closedPart =
        entry.closedCount > 0
          ? `${formatINR(entry.closedRevenue)} (${entry.closedCount} deal${entry.closedCount > 1 ? 's' : ''})`
          : '₹0';
      const pendingPart =
        entry.pendingCount > 0
          ? `${entry.pendingCount} quote${entry.pendingCount > 1 ? 's' : ''} (${formatINR(entry.pendingRevenue)})`
          : '0 quotes';

      staffPerformanceDetails.push(
        `${medal} *${entry.name}:* ${closedPart} Closed | ${pendingPart} Pending`
      );
    });
  } else {
    staffPerformanceDetails.push(`• No quotes or closed sales logged today`);
  }

  // 4. Priority Client Action Targets for Tomorrow Morning
  const activeLeads = followUps
    .filter((f) => f.status === 'pending' || f.status === 'called_interested')
    .sort((a, b) => b.quotedAmount - a.quotedAmount)
    .slice(0, 3);

  const priorityTargetDetails: string[] = [];
  if (activeLeads.length > 0) {
    activeLeads.forEach((lead, idx) => {
      const advStr = lead.advanceDeposit ? ` (Adv: ${formatINR(lead.advanceDeposit)})` : '';
      const rep = lead.assignedStaffName || 'Sales Staff';
      const callTime = lead.scheduledFor || 'Morning 10:30 AM';
      const safeLeadName = isZkEncrypted(lead.customerName)
        ? 'Confidential Client (E2EE)'
        : lead.customerName || 'Customer';
      const safeLeadPhone = isZkEncrypted(lead.customerWhatsapp)
        ? 'Protected'
        : `+91 ${lead.customerWhatsapp}`;
      priorityTargetDetails.push(
        `${idx + 1}. *${safeLeadName}* (${safeLeadPhone})\n   └ *Deal Size:* ${formatINR(lead.quotedAmount)}${advStr}\n   └ *Interested In:* ${lead.itemsSummary}\n   └ *Assigned Rep:* ${rep} • Call: ${callTime}`
      );
    });
  } else {
    priorityTargetDetails.push(`• No pending client follow-up calls scheduled for tomorrow`);
  }

  // 5. Inventory Restock Alert (Sold out or single piece remaining)
  const lowStockProducts = products.filter(
    (p) => p.stock_quantity !== undefined && p.stock_quantity <= 1
  );

  let lowStockAlertsSection = '';
  if (lowStockProducts.length > 0) {
    const alertLines = lowStockProducts.slice(0, 3).map((p) => {
      const qtyStr =
        p.stock_quantity === 0
          ? '0 units left (SOLD OUT)'
          : `${p.stock_quantity} unit left (Handcrafted floor piece)`;
      return `• *${p.name}* — ${qtyStr}`;
    });
    lowStockAlertsSection = `\n━━━━━━━━━━━━━━━━━━━━━━\n⚠️ *INVENTORY RESTOCK ALERT*\n${alertLines.join('\n')}\n`;
  }

  const appBaseUrl =
    (process.env.NEXT_PUBLIC_APP_URL || 'https://wisemantech.vercel.app').replace(/\/$/, '');
  const adminUrl = `${appBaseUrl}/s/${showroom.slug}`;
  const showroomTitle = showroom.name || 'Alishan Furnitures';

  const message = `🏛️ *${showroomTitle} - Daily Closing Report*
📅 *${todayStr}*
━━━━━━━━━━━━━━━━━━━━━━

💰 *TODAY'S FINANCIAL SUMMARY*
• 💵 *Revenue Closed Today:* ${formatINR(todayRevenue)} (${closedQuotes.length} Deals)
• 💳 *Advance Tokens Collected:* ${formatINR(advanceCollected)}
• 🛋️ *Showroom Pieces Sold:* ${totalUnitsSold} ${totalUnitsSold === 1 ? 'Unit' : 'Units'}
• 🧾 *Quotes Pending:* ${allPendingQuotes.length} ${allPendingQuotes.length === 1 ? 'Quote' : 'Quotes'}

━━━━━━━━━━━━━━━━━━━━━━
🛋️ *PIECES CLEARED OFF THE FLOOR TODAY*
${soldPiecesDetails.join('\n')}

━━━━━━━━━━━━━━━━━━━━━━
👥 *SALES TEAM PERFORMANCE*
${staffPerformanceDetails.join('\n')}

━━━━━━━━━━━━━━━━━━━━━━
🎯 *TOP CLIENT TARGETS FOR TOMORROW MORNING*
${priorityTargetDetails.join('\n')}
${lowStockAlertsSection}━━━━━━━━━━━━━━━━━━━━━━
📱 *Live Showroom Command Center:*
${adminUrl}`;

  return {
    message,
    templateParams: [
      showroomTitle,
      todayStr,
      `${formatINR(todayRevenue)} (${closedQuotes.length} Deals, ${totalUnitsSold} Units)`,
      formatINR(advanceCollected),
      `${allPendingQuotes.length} Pending (${formatINR(totalPendingPipeline)})`,
      adminUrl,
    ],
    showroom,
    summary: {
      todayRevenue,
      pendingAmount: totalPendingPipeline,
      totalQuotesCount: todayQuotes.length,
      priorityCallsCount: activeLeads.length,
    },
  };
}

/**
 * Dispatches the 10:00 PM Daily Closing WhatsApp report to Showroom Owner(s)
 */
export async function dispatchDaily10pmWhatsAppReport(
  targetShowroom?: ShowroomConfig
): Promise<{
  success: boolean;
  result: TwilioSendResult;
  message: string;
  dispatchedTo?: string;
  dispatchedCount?: number;
}> {
  if (targetShowroom) {
    const { message, templateParams } = await compileDaily10pmClosingReport(targetShowroom);
    const ownerNumber =
      targetShowroom.whatsapp_number ||
      targetShowroom.phone ||
      process.env.OWNER_WHATSAPP_NUMBER ||
      '7676482481';

    const result = await sendTwilioWhatsAppMessage({
      to: ownerNumber,
      message,
      templateParams,
    });

    return {
      success: result.success,
      result,
      message,
      dispatchedTo: result.dispatchedTo,
      dispatchedCount: 1,
    };
  }

  const allShowrooms = await dbGetAllShowrooms();
  const activeShowrooms = allShowrooms.filter((s) => evaluateShowroomAccess(s).isAllowed);
  const queue = activeShowrooms.length > 0 ? activeShowrooms : [await dbGetShowroomBySlug()];

  let primaryResult: TwilioSendResult = { success: true, simulated: true };
  let primaryMessage = '';
  let sentCount = 0;

  const BATCH_SIZE = 5;
  for (let i = 0; i < queue.length; i += BATCH_SIZE) {
    const batch = queue.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.allSettled(
      batch.map(async (sr) => {
        const compiled = await compileDaily10pmClosingReport(sr);
        const ownerNumber =
          sr.whatsapp_number || sr.phone || process.env.OWNER_WHATSAPP_NUMBER || '7676482481';
        const res = await sendTwilioWhatsAppMessage({
          to: ownerNumber,
          message: compiled.message,
          templateParams: compiled.templateParams,
        });
        return { res, compiled };
      })
    );

    batchResults.forEach((entry, idx) => {
      if (entry.status === 'fulfilled') {
        const { res, compiled } = entry.value;
        if (res.success) sentCount++;
        if (i === 0 && idx === 0) {
          primaryResult = res;
          primaryMessage = compiled.message;
        }
      }
    });
  }

  return {
    success: sentCount > 0,
    result: primaryResult,
    message: primaryMessage,
    dispatchedTo: primaryResult.dispatchedTo,
    dispatchedCount: sentCount,
  };
}
