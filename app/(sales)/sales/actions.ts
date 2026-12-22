'use server';

import crypto from 'crypto';
import {
  CreateQuotePayload,
  StaffSession,
  QuoteStatus,
  DiscountType,
  ShowroomConfig,
  FollowUpLead,
} from '@/lib/types/database';
import { computeShowroomFinancials, extractValidIndianPhone } from '@/lib/utils';
import { isZkEncrypted } from '@/lib/security/zk-crypto';
import {
  dbGetShowroomBySlug,
  dbFindShowroomByExactId,
  dbVerifyPin,
  dbGetAllProducts,
  dbGetAllStaff,
  dbGetAllFollowUps,
  dbSaveQuoteAndFollowUp,
  dbUpdateQuoteAndFollowUpStatus,
  dbUpdateFollowUpStatus,
  dbDecrementProductStock,
  dbAddProduct,
  evaluateShowroomAccess,
} from '@/lib/store/db';
import { revalidatePath } from 'next/cache';
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  getScopedRateLimitKey,
} from '@/lib/security/rate-limit';
import {
  setSalesSessionCookie,
  clearSalesSessionCookie,
  assertServerSalesOrAdminSession,
  isOutsideHttpRequestContext,
} from '@/lib/security/session';

function safeRevalidate(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Non-fatal when called outside Next.js request context (e.g. tests)
  }
}

function revalidateShowroomPaths(slug: string, paths: string[]) {
  const encoded = encodeURIComponent(slug);
  for (const p of paths) {
    safeRevalidate(p);
    if (p === '/admin' || p.startsWith('/admin/') || p === '/sales') {
      safeRevalidate(`/s/${encoded}${p}`);
    }
  }
}

async function resolveTargetShowroom(
  expectedShowroomId?: string
): Promise<{ ok: true; showroom: ShowroomConfig } | { ok: false; error: string }> {
  const cleanId = (expectedShowroomId || '').trim();
  const outsideHttp = await isOutsideHttpRequestContext();
  if (!cleanId) {
    if (outsideHttp) {
      return { ok: true, showroom: await dbGetShowroomBySlug() };
    }
    return {
      ok: false,
      error: 'Workspace mismatch detected. Please reopen your showroom link and try again.',
    };
  }
  const showroom = await dbFindShowroomByExactId(cleanId);
  if (!showroom || showroom.id !== cleanId) {
    return { ok: false, error: 'Showroom workspace not found.' };
  }
  return { ok: true, showroom };
}

function assertActiveShowroomAccess(
  showroom: ShowroomConfig
): { ok: true } | { ok: false; error: string } {
  const access = evaluateShowroomAccess(showroom);
  if (access.isAllowed) return { ok: true };
  if (access.reason === 'paused') {
    return {
      ok: false,
      error: 'Workspace is currently paused. Contact Furniture OS support to reactivate.',
    };
  }
  return {
    ok: false,
    error: 'Showroom trial or subscription has expired. Please renew to continue.',
  };
}

/**
 * Server Action: Instant Verify salesman 4-digit PIN with Brute-Force Rate Limiting.
 */
export async function verifyPin(
  pin: string,
  expectedShowroomId?: string
): Promise<{ success: boolean; staff?: StaffSession; followUps?: FollowUpLead[]; showroomId?: string; showroomName?: string; error?: string }> {
  try {
    if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      return { success: false, error: 'PIN must be exactly 4 digits.' };
    }

    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const rateKey = await getScopedRateLimitKey('sales_terminal', showroom.id);
    const rateCheck = checkRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return {
        success: false,
        error: `Terminal temporarily locked due to repeated incorrect attempts. Please retry in ${rateCheck.retryAfterSeconds} seconds.`,
      };
    }

    const res = await dbVerifyPin(pin, showroom.id, false);

    if (res.success && res.staff) {
      resetRateLimit(rateKey);
      const [, followUps] = await Promise.all([
        setSalesSessionCookie(res.staff, showroom.id),
        dbGetAllFollowUps(showroom.id),
      ]);
      return { ...res, followUps, showroomId: showroom.id, showroomName: showroom.name };
    }

    const failRecord = recordFailedAttempt(rateKey);
    if (failRecord.isLocked) {
      return {
        success: false,
        error: `Too many incorrect attempts. Terminal locked for ${failRecord.retryAfterSeconds} seconds.`,
      };
    }

    return {
      success: false,
      error: res.error || 'Incorrect PIN. Please check your credentials or ask the owner.',
    };
  } catch (error) {
    console.error('Error verifying PIN:', error);
    return { success: false, error: 'Failed to verify PIN.' };
  }
}

export async function logoutSalesAction(expectedShowroomId?: string): Promise<{ success: boolean }> {
  await clearSalesSessionCookie(expectedShowroomId);
  return { success: true };
}

/**
 * Server Action: Create Quote with Server-Verified Financial Math & Lead Attribution.
 */
export async function createQuote(
  payload: CreateQuotePayload,
  expectedShowroomId?: string
): Promise<{ success: boolean; quoteId?: string; error?: string }> {
  try {
    const {
      staffId,
      customerName,
      customerWhatsapp,
      subtotal,
      discountType,
      discountValue,
      items,
    } = payload;

    if (!staffId) {
      return { success: false, error: 'Terminal session expired.' };
    }

    if (!customerName || !customerName.trim()) {
      return { success: false, error: "Please enter the customer's full name." };
    }

    const sanitizedCustomerName = isZkEncrypted(customerName)
      ? customerName.trim().slice(0, 1024)
      : customerName.trim().slice(0, 80);
    const sanitizedOrderNotes = payload.orderNotes?.trim()
      ? isZkEncrypted(payload.orderNotes)
        ? payload.orderNotes.trim().slice(0, 2048)
        : payload.orderNotes.trim().slice(0, 500)
      : undefined;

    let cleanWhatsapp = '';
    if (isZkEncrypted(customerWhatsapp)) {
      cleanWhatsapp = customerWhatsapp.trim().slice(0, 1024);
    } else {
      cleanWhatsapp = customerWhatsapp.replace(/\D/g, '');
      if (cleanWhatsapp.startsWith('91') && cleanWhatsapp.length === 12) {
        cleanWhatsapp = cleanWhatsapp.slice(2);
      } else if (cleanWhatsapp.startsWith('0') && cleanWhatsapp.length === 11) {
        cleanWhatsapp = cleanWhatsapp.slice(1);
      }
      if (!/^[6-9]\d{9}$/.test(cleanWhatsapp)) {
        return { success: false, error: 'Valid 10-digit Indian WhatsApp number required.' };
      }
    }

    if (!items || items.length === 0) {
      return { success: false, error: 'Please select pieces for the quote.' };
    }

    // Server-Side Financial Math Verification
    const verifiedSubtotal = Math.max(0, Number(subtotal) || 0);
    const verifiedDiscountValue = Math.max(0, Number(discountValue) || 0);
    let verifiedDiscountAmount = 0;
    if (discountType === 'percentage') {
      const clampedPct = Math.min(100, verifiedDiscountValue);
      verifiedDiscountAmount = Math.round(verifiedSubtotal * (clampedPct / 100));
    } else {
      verifiedDiscountAmount = Math.min(verifiedSubtotal, verifiedDiscountValue);
    }
    const verifiedFinalPrice = Math.max(0, verifiedSubtotal - verifiedDiscountAmount);
    const verifiedAdvance = payload.advanceDeposit
      ? Math.min(verifiedFinalPrice, Math.max(0, Number(payload.advanceDeposit) || 0))
      : 0;

    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const verifiedStaffId = auth.session?.id || staffId;

    // 1. Sold Out Stock Check
    const allProducts = await dbGetAllProducts(showroom.id);
    for (const item of items) {
      const p = allProducts.find((prod) => prod.id === item.productId);
      if (p && !p.is_active) {
        return {
          success: false,
          error: `"${item.name}" has been marked sold out and cannot be added to a new quote.`,
        };
      }
    }

    const itemsSummary = items
      .map((it) => (it.quantity && it.quantity > 1 ? `${it.name} (x${it.quantity})` : it.name))
      .join(' + ');

    const allStaff = await dbGetAllStaff(showroom.id);
    const currentStaff = allStaff.find((s) => s.id === verifiedStaffId);
    const dynamicStaffName = currentStaff?.name || auth.session?.name || 'Sales Staff';

    const quoteId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const mappedItems = items.map((it, idx) => {
      const fullProd = allProducts.find((p) => p.id === it.productId);
      const resolvedImg =
        it.imageUrl ||
        fullProd?.image_url ||
        'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
      return {
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        price_at_time: it.priceAtTime,
        quantity: it.quantity || 1,
        product: {
          id: it.productId,
          name: it.name,
          material: fullProd?.material || 'Handcrafted Premium Finish',
          dimensions: fullProd?.dimensions || 'Standard Dimensions',
          more_info: fullProd?.more_info,
          image_url: resolvedImg,
        },
      };
    });

    const saveRes = await dbSaveQuoteAndFollowUp(
      {
        id: quoteId,
        created_at: nowIso,
        updated_at: nowIso,
        customer_name: sanitizedCustomerName,
        customer_whatsapp: cleanWhatsapp,
        subtotal: verifiedSubtotal,
        discount_type: discountType,
        discount_value: verifiedDiscountValue,
        final_price: verifiedFinalPrice,
        advance_deposit: verifiedAdvance > 0 ? verifiedAdvance : undefined,
        order_notes: sanitizedOrderNotes,
        status: 'pending',
        staffName: dynamicStaffName,
        itemsSummary,
        itemsCount: items.length,
        staff: currentStaff
          ? { id: currentStaff.id, name: currentStaff.name, role: currentStaff.role }
          : undefined,
        items: mappedItems,
        quote_items: mappedItems.map((it) => ({
          id: it.id,
          price_at_time: it.price_at_time,
          product: {
            name: it.product.name,
            image_url: it.product.image_url,
          },
        })),
      },
      verifiedStaffId,
      showroom.id
    );

    if (!saveRes.success) {
      return {
        success: false,
        error: saveRes.error || 'Failed to save quote.',
      };
    }

    revalidateShowroomPaths(showroom.slug, ['/sales', '/admin', '/admin/products', '/admin/analytics', '/']);

    return {
      success: true,
      quoteId: saveRes.quoteId,
    };
  } catch (error) {
    console.error('Unhandled error in createQuote:', error);
    return {
      success: false,
      error: 'An unexpected error occurred while generating quote.',
    };
  }
}

/**
 * Server Action: Mark follow-up as contacted / called by salesperson
 */
export async function markFollowUpContactedAction(
  leadId: string,
  expectedShowroomId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const leads = await dbGetAllFollowUps(showroom.id);
    const target = leads.find((l) => l.id === leadId);
    if (!target) {
      return { success: false, error: 'Follow-up lead not found.' };
    }
    if (auth.session && auth.session.role !== 'admin' && target.assignedStaffId !== auth.session.id) {
      return { success: false, error: 'Unauthorized: You can only update your own assigned leads.' };
    }

    const nextStatus = target.status === 'called_interested' ? 'pending' : 'called_interested';
    const res = await dbUpdateFollowUpStatus(leadId, nextStatus, undefined, showroom.id);
    revalidateShowroomPaths(showroom.slug, ['/sales', '/admin']);
    return { success: res.success, error: res.error };
  } catch (err) {
    console.error('Error in markFollowUpContactedAction:', err);
    return { success: false, error: 'Failed to update follow-up.' };
  }
}

/**
 * Server Action: Mark Deal Closed / Sold by salesperson immediately
 */
export async function markQuoteSoldAction(
  quoteId: string,
  leadId?: string,
  expectedShowroomId?: string
): Promise<{
  success: boolean;
  error?: string;
  affectedProducts?: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[];
}> {
  try {
    if (!quoteId && !leadId) return { success: false, error: 'Quote or lead reference missing.' };
    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    if (auth.session && auth.session.role !== 'admin') {
      const leads = await dbGetAllFollowUps(showroom.id);
      const target = leads.find((l) => (leadId && l.id === leadId) || (quoteId && l.quoteId === quoteId));
      if (!target || target.assignedStaffId !== auth.session.id) {
        return { success: false, error: 'Unauthorized: You can only close deals assigned to you.' };
      }
    }
    const res = await dbUpdateQuoteAndFollowUpStatus(quoteId, 'closed', leadId, showroom.id);
    revalidateShowroomPaths(showroom.slug, ['/sales', '/admin', '/admin/products', '/']);
    return res;
  } catch (err: any) {
    console.error('Error in markQuoteSoldAction:', err);
    return { success: false, error: err?.message || 'Failed to record deal completion.' };
  }
}

/**
 * Server Action: Update Quote Status by Salesperson (sold, pending, no_deal)
 */
export async function updateSalesQuoteStatusAction(
  quoteId: string,
  status: QuoteStatus,
  leadId?: string,
  expectedShowroomId?: string
): Promise<{
  success: boolean;
  status: QuoteStatus;
  error?: string;
  affectedProducts?: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[];
}> {
  try {
    if (!quoteId && !leadId) {
      return { success: false, status, error: 'Quote or lead reference missing.' };
    }

    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, status, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, status, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, status, error: auth.error };
    }
    if (auth.session && auth.session.role !== 'admin') {
      const leads = await dbGetAllFollowUps(showroom.id);
      const target = leads.find((l) => (leadId && l.id === leadId) || (quoteId && l.quoteId === quoteId));
      if (!target || target.assignedStaffId !== auth.session.id) {
        return {
          success: false,
          status,
          error: 'Unauthorized: You can only update follow-up quotes assigned to you.',
        };
      }
    }

    const res = await dbUpdateQuoteAndFollowUpStatus(quoteId, status, leadId, showroom.id);
    if (!res.success) {
      return {
        success: false,
        status,
        error: res.error || 'Failed to update quote status.',
      };
    }

    revalidateShowroomPaths(showroom.slug, ['/sales', '/admin', '/admin/products', '/admin/analytics', '/']);

    return {
      success: true,
      status,
      affectedProducts: res.affectedProducts,
    };
  } catch (err: any) {
    console.error('Error in updateSalesQuoteStatusAction:', err);
    return {
      success: false,
      status,
      error: err?.message || 'Failed to update quote status.',
    };
  }
}

export async function addProductStockAction(
  productData: {
    name: string;
    price: number;
    material: string;
    dimensions: string;
    more_info?: string;
    image_url?: string;
    category?: string;
    is_active?: boolean;
    stock_quantity?: number;
  },
  expectedShowroomId?: string
) {
  try {
    if (!productData.name || !productData.price || !productData.material || !productData.dimensions) {
      return {
        success: false,
        error: 'Please fill in all furniture details (Name, Price, Material, Dimensions).',
      };
    }

    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const cleanName = productData.name.trim().slice(0, 100);
    const cleanPrice = Math.max(0, Number(productData.price) || 0);
    const cleanStock = Math.max(1, Math.min(999, parseInt(String(productData.stock_quantity || 1)) || 1));

    const res = await dbAddProduct(
      {
        ...productData,
        name: cleanName,
        price: cleanPrice,
        stock_quantity: cleanStock,
      },
      showroom.id
    );

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to add furniture product.' };
    }

    revalidateShowroomPaths(showroom.slug, ['/admin/products', '/sales']);
    return { success: true, product: res.product };
  } catch (err) {
    console.error('Error adding product from sales floor:', err);
    return { success: false, error: 'Failed to add new furniture product.' };
  }
}

/**
 * Server Action: Direct Showroom Walk-In Sale (Purchase without a Quote)
 */
export async function directMarkProductSoldAction(
  productId: string,
  quantityToDeduct: number = 1,
  staffId?: string,
  staffName?: string,
  customerName?: string,
  customerPhone?: string,
  saleOptions?: {
    discountType?: DiscountType;
    discountValue?: number;
    orderNotes?: string;
    advanceDeposit?: number;
  },
  expectedShowroomId?: string
): Promise<{
  success: boolean;
  quoteId?: string;
  remainingStock?: number;
  isSoldOut?: boolean;
  error?: string;
}> {
  try {
    if (!productId) return { success: false, error: 'Product ID is required.' };

    const cleanQty = Math.max(1, Math.min(50, Math.floor(quantityToDeduct) || 1));
    const resolved = await resolveTargetShowroom(expectedShowroomId);
    if (!resolved.ok) {
      return { success: false, error: resolved.error };
    }
    const showroom = resolved.showroom;
    const accessCheck = assertActiveShowroomAccess(showroom);
    if (!accessCheck.ok) {
      return { success: false, error: accessCheck.error };
    }
    const auth = await assertServerSalesOrAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbDecrementProductStock(productId, cleanQty, showroom.id);

    if (!res.success || !res.product) {
      return { success: false, error: 'Product not found or already sold out.' };
    }

    const product = res.product;
    const rawSubtotal = Number(product.price) * cleanQty;
    const discountType: DiscountType = saleOptions?.discountType || 'flat';
    const math = computeShowroomFinancials(
      rawSubtotal,
      discountType,
      saleOptions?.discountValue || 0,
      saleOptions?.advanceDeposit
    );

    const walkInQuoteId = `walkin-${crypto.randomUUID()}`;
    const activeStaffId = auth.session?.id || staffId || '';
    const activeStaffName = auth.session?.name || staffName || 'Showroom Staff';
    const cleanCustomerName = customerName?.trim()
      ? isZkEncrypted(customerName)
        ? customerName.trim().slice(0, 1024)
        : customerName.trim().slice(0, 80)
      : 'Walk-In Customer';
    const cleanWhatsapp = isZkEncrypted(customerPhone)
      ? customerPhone!.trim().slice(0, 1024)
      : extractValidIndianPhone(customerPhone) || '';
    const cleanNotes = saleOptions?.orderNotes?.trim()
      ? isZkEncrypted(saleOptions.orderNotes)
        ? saleOptions.orderNotes.trim().slice(0, 2048)
        : saleOptions.orderNotes.trim().slice(0, 500)
      : undefined;

    const nowIso = new Date().toISOString();

    await dbSaveQuoteAndFollowUp(
      {
        id: walkInQuoteId,
        created_at: nowIso,
        updated_at: nowIso,
        customer_name: cleanCustomerName,
        customer_whatsapp: cleanWhatsapp,
        subtotal: math.subtotal,
        discount_type: discountType,
        discount_value: math.discountValue,
        final_price: math.finalPrice,
        advance_deposit: math.advanceDeposit > 0 ? math.advanceDeposit : undefined,
        order_notes: cleanNotes,
        status: 'closed',
        staffName: activeStaffName,
        itemsSummary: `${product.name} (Walk-In Sale)`,
        itemsCount: cleanQty,
        staff: {
          id: activeStaffId,
          name: activeStaffName,
          role: 'sales',
        },
        items: [
          {
            id: `item-${Date.now()}`,
            price_at_time: Number(product.price),
            quantity: cleanQty,
            product: {
              id: product.id,
              name: product.name,
              material: product.material,
              dimensions: product.dimensions,
              more_info: product.more_info,
              image_url: product.image_url,
            },
          },
        ],
        quote_items: [
          {
            id: `item-${Date.now()}`,
            price_at_time: Number(product.price),
            product: {
              name: product.name,
              image_url: product.image_url,
            },
          },
        ],
      },
      activeStaffId,
      showroom.id
    );

    revalidateShowroomPaths(showroom.slug, ['/sales', '/admin', '/admin/products', '/']);

    return {
      success: true,
      quoteId: walkInQuoteId,
      remainingStock: res.remainingStock,
      isSoldOut: res.isSoldOut,
    };
  } catch (err: any) {
    console.error('Error in directMarkProductSoldAction:', err);
    return { success: false, error: err?.message || 'Failed to record direct sale.' };
  }
}
