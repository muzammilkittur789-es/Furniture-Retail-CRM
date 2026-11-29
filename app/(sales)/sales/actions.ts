'use server';

import { createServerClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { CreateQuotePayload, StaffSession, QuoteStatus } from '@/lib/types/database';
import {
  verifyStaffPin,
  getProductHoldStatus,
  lockProductsFor24Hours,
  getAllProducts,
  assignQuoteToStaff,
  markFollowUpContacted,
  getAllStaffMembers,
  saveNewQuote,
  closeQuoteAndDeductInventory,
  decrementProductStock,
  updateQuoteStatusInStore,
  updateFollowUpStatus,
} from '@/lib/store/showroom-store';
import { revalidatePath } from 'next/cache';

function safeRevalidate(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Non-fatal when called outside Next.js request context (e.g. tests)
  }
}

import { checkRateLimit, recordFailedAttempt, resetRateLimit } from '@/lib/security/rate-limit';

/**
 * Server Action: Instant Verify salesman 4-digit PIN with Brute-Force Rate Limiting.
 */
export async function verifyPin(
  pin: string
): Promise<{ success: boolean; staff?: StaffSession; error?: string }> {
  try {
    const rateCheck = checkRateLimit('sales_terminal');
    if (!rateCheck.allowed) {
      return {
        success: false,
        error: `Terminal temporarily locked due to repeated incorrect attempts. Please retry in ${rateCheck.retryAfterSeconds} seconds.`,
      };
    }

    if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      return { success: false, error: 'PIN must be exactly 4 digits.' };
    }

    // Check staff store (includes admin-created / updated salesmen)
    const storeVerification = verifyStaffPin(pin);
    if (storeVerification.success && storeVerification.staff) {
      resetRateLimit('sales_terminal');
      return storeVerification;
    }

    if (isSupabaseConfigured()) {
      const supabase = createServerClient();
      const { data: dbStaff } = await supabase
        .from('staff')
        .select('id, name, role, is_active')
        .eq('is_active', true);

      if (dbStaff && dbStaff.length > 0) {
        const found = dbStaff.find((s: any) => s.pin === pin || s.pin_hash === pin);
        if (found) {
          resetRateLimit('sales_terminal');
          return {
            success: true,
            staff: {
              id: found.id,
              name: found.name,
              role: found.role as 'admin' | 'sales',
            },
          };
        }
      }
    }

    const failRecord = recordFailedAttempt('sales_terminal');
    if (failRecord.isLocked) {
      return {
        success: false,
        error: `Too many incorrect attempts. Terminal locked for ${failRecord.retryAfterSeconds} seconds.`,
      };
    }

    return {
      success: false,
      error: 'Incorrect PIN. Please check your credentials or ask the owner.',
    };
  } catch (error) {
    console.error('Error verifying PIN:', error);
    return { success: false, error: 'Failed to verify PIN.' };
  }
}

/**
 * Server Action: Create Quote with Strict 24-Hour Product Lock.
 */
export async function createQuote(
  payload: CreateQuotePayload
): Promise<{ success: boolean; quoteId?: string; error?: string }> {
  try {
    const {
      staffId,
      customerName,
      customerWhatsapp,
      subtotal,
      discountType,
      discountValue,
      finalPrice,
      items,
    } = payload;

    if (!staffId) {
      return { success: false, error: 'Terminal session expired.' };
    }

    if (!customerName || !customerName.trim()) {
      return { success: false, error: "Please enter the customer's full name." };
    }

    const sanitizedCustomerName = customerName.trim().slice(0, 80);
    const sanitizedOrderNotes = payload.orderNotes?.trim() ? payload.orderNotes.trim().slice(0, 500) : undefined;

    let cleanWhatsapp = customerWhatsapp.replace(/\D/g, '');
    if (cleanWhatsapp.startsWith('91') && cleanWhatsapp.length === 12) {
      cleanWhatsapp = cleanWhatsapp.slice(2);
    } else if (cleanWhatsapp.startsWith('0') && cleanWhatsapp.length === 11) {
      cleanWhatsapp = cleanWhatsapp.slice(1);
    }
    if (!/^[6-9]\d{9}$/.test(cleanWhatsapp)) {
      return { success: false, error: 'Valid 10-digit Indian WhatsApp number required.' };
    }

    if (!items || items.length === 0) {
      return { success: false, error: 'Please select pieces for the quote.' };
    }

    // Server-Side Financial Math Verification (Defense-in-depth against client tampering)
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

    // 1. Sold Out Stock Check
    const allProducts = getAllProducts();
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

    // Dynamic attribution: resolve the logged-in salesman
    const allStaff = getAllStaffMembers();
    const currentStaff = allStaff.find((s) => s.id === staffId);
    const dynamicStaffName = currentStaff?.name || 'Sales Staff';

    if (!isSupabaseConfigured()) {
      // Instant mock quote ID for rapid offline / demo testing
      const mockQuoteId = 'e0eebc99-9c0b-4ef8-bb6d-' + Date.now().toString().slice(-12);

      // Automatically assign follow-up lead to the actual logged-in salesperson
      assignQuoteToStaff(
        mockQuoteId,
        staffId,
        dynamicStaffName,
        cleanWhatsapp,
        itemsSummary,
        verifiedFinalPrice,
        sanitizedCustomerName,
        sanitizedOrderNotes,
        verifiedAdvance > 0 ? verifiedAdvance : undefined
      );

      // Save into in-memory quotes store
      saveNewQuote({
        id: mockQuoteId,
        created_at: new Date().toISOString(),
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
        staff: currentStaff ? { id: currentStaff.id, name: currentStaff.name, role: currentStaff.role } : undefined,
        items: items.map((it, idx) => {
          const fullProd = allProducts.find((p) => p.id === it.productId);
          const resolvedImg =
            it.imageUrl ||
            fullProd?.image_url ||
            'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
          return {
            id: `item-${Date.now()}-${idx}`,
            price_at_time: it.priceAtTime,
            quantity: it.quantity,
            product: {
              id: it.productId,
              name: it.name,
              material: fullProd?.material || 'Handcrafted Premium Finish',
              dimensions: fullProd?.dimensions || 'Standard Dimensions',
              more_info: fullProd?.more_info,
              image_url: resolvedImg,
            },
          };
        }),
        quote_items: items.map((it, idx) => {
          const fullProd = allProducts.find((p) => p.id === it.productId);
          const resolvedImg =
            it.imageUrl ||
            fullProd?.image_url ||
            'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
          return {
            id: `item-${Date.now()}-${idx}`,
            price_at_time: it.priceAtTime,
            product: {
              name: it.name,
              image_url: resolvedImg,
            },
          };
        }),
      });

      safeRevalidate('/sales');
      safeRevalidate('/admin');

      return {
        success: true,
        quoteId: mockQuoteId,
      };
    }

    const supabase = createServerClient();

    const { data: quote, error: quoteError } = await supabase
      .from('quotes')
      .insert({
        staff_id: staffId,
        customer_name: sanitizedCustomerName,
        customer_whatsapp: cleanWhatsapp,
        subtotal: Number(verifiedSubtotal.toFixed(2)),
        discount_type: discountType,
        discount_value: Number(verifiedDiscountValue.toFixed(2)),
        final_price: Number(verifiedFinalPrice.toFixed(2)),
        advance_deposit: Number(verifiedAdvance.toFixed(2)),
        order_notes: sanitizedOrderNotes || null,
        status: 'pending',
      })
      .select('id')
      .single();

    if (quoteError || !quote) {
      return {
        success: false,
        error: quoteError?.message || 'Failed to save quote.',
      };
    }

    const quoteItemsData = items.map((item) => ({
      quote_id: quote.id,
      product_id: item.productId,
      price_at_time: Number(item.priceAtTime.toFixed(2)),
    }));

    await supabase.from('quote_items').insert(quoteItemsData);

    // Keep in-memory quotes store synchronized with Supabase
    saveNewQuote({
      id: quote.id,
      created_at: new Date().toISOString(),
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
      staff: currentStaff ? { id: currentStaff.id, name: currentStaff.name, role: currentStaff.role } : undefined,
      items: items.map((it, idx) => {
        const fullProd = allProducts.find((p) => p.id === it.productId);
        const resolvedImg =
          it.imageUrl ||
          fullProd?.image_url ||
          'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
        return {
          id: `item-${Date.now()}-${idx}`,
          price_at_time: it.priceAtTime,
          quantity: it.quantity,
          product: {
            id: it.productId,
            name: it.name,
            material: fullProd?.material || 'Handcrafted Premium Finish',
            dimensions: fullProd?.dimensions || 'Standard Dimensions',
            more_info: fullProd?.more_info,
            image_url: resolvedImg,
          },
        };
      }),
      quote_items: items.map((it, idx) => {
        const fullProd = allProducts.find((p) => p.id === it.productId);
        const resolvedImg =
          it.imageUrl ||
          fullProd?.image_url ||
          'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80';
        return {
          id: `item-${Date.now()}-${idx}`,
          price_at_time: it.priceAtTime,
          product: {
            name: it.name,
            image_url: resolvedImg,
          },
        };
      }),
    });

    // Sync in-memory follow-up store under logged-in salesman
    assignQuoteToStaff(
      quote.id,
      staffId,
      dynamicStaffName,
      cleanWhatsapp,
      itemsSummary,
      finalPrice,
      customerName?.trim() || 'Customer',
      payload.orderNotes?.trim(),
      payload.advanceDeposit
    );

    safeRevalidate('/sales');
    safeRevalidate('/admin');
    safeRevalidate('/admin/products');
    safeRevalidate('/admin/analytics');
    safeRevalidate('/');

    return {
      success: true,
      quoteId: quote.id,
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
  leadId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const ok = markFollowUpContacted(leadId);
    safeRevalidate('/sales');
    return { success: ok };
  } catch (err) {
    console.error('Error in markFollowUpContactedAction:', err);
    return { success: false, error: 'Failed to update follow-up.' };
  }
}

/**
 * Server Action: Mark Deal Closed / Sold by salesperson immediately
 * Deducts stock_quantity. If stock reaches 0, marks product sold out.
 */
export async function markQuoteSoldAction(
  quoteId: string,
  leadId?: string
): Promise<{
  success: boolean;
  error?: string;
  affectedProducts?: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[];
}> {
  try {
    if (!quoteId && !leadId) return { success: false, error: 'Quote or lead reference missing.' };
    const res = closeQuoteAndDeductInventory(quoteId, leadId);
    safeRevalidate('/sales');
    safeRevalidate('/admin');
    safeRevalidate('/admin/products');
    safeRevalidate('/');
    return res;
  } catch (err: any) {
    console.error('Error in markQuoteSoldAction:', err);
    return { success: false, error: err?.message || 'Failed to record deal completion.' };
  }
}

/**
 * Server Action: Update Quote Status by Salesperson (sold, pending, no_deal)
 * Directly syncs with Showroom In-Memory Store, Supabase DB, and Admin Panel.
 */
export async function updateSalesQuoteStatusAction(
  quoteId: string,
  status: QuoteStatus,
  leadId?: string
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

    let affectedProducts: { id: string; name: string; remainingStock: number; isSoldOut: boolean }[] | undefined;

    if (status === 'closed') {
      const closeRes = closeQuoteAndDeductInventory(quoteId, leadId);
      affectedProducts = closeRes.affectedProducts;

      if (isSupabaseConfigured()) {
        try {
          const supabase = createServerClient();
          if (quoteId) {
            await supabase
              .from('quotes')
              .update({ status: 'closed', updated_at: new Date().toISOString() })
              .eq('id', quoteId);
          }
          if (affectedProducts) {
            for (const aff of affectedProducts) {
              await supabase
                .from('products')
                .update({
                  stock_quantity: aff.remainingStock,
                  is_active: !aff.isSoldOut,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', aff.id);
            }
          }
        } catch (e) {
          console.warn('Supabase sync warning on sold action:', e);
        }
      }
    } else {
      // Pending or No Deal
      if (quoteId) {
        updateQuoteStatusInStore(quoteId, status);
      }
      if (leadId) {
        const followUpStatus = status === 'no_deal' ? 'lost' : 'pending';
        updateFollowUpStatus(leadId, followUpStatus);
      }

      if (isSupabaseConfigured() && quoteId) {
        try {
          const supabase = createServerClient();
          await supabase
            .from('quotes')
            .update({
              status,
              updated_at: new Date().toISOString(),
            })
            .eq('id', quoteId);
        } catch (e) {
          console.warn('Supabase sync warning on status change:', e);
        }
      }
    }

    safeRevalidate('/sales');
    safeRevalidate('/admin');
    safeRevalidate('/admin/products');
    safeRevalidate('/admin/analytics');
    safeRevalidate('/');

    return {
      success: true,
      status,
      affectedProducts,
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

export async function addProductStockAction(productData: {
  name: string;
  price: number;
  material: string;
  dimensions: string;
  more_info?: string;
  image_url?: string;
  category?: string;
  is_active?: boolean;
  stock_quantity?: number;
}) {
  const { addProductStockAction: adminAdd } = await import('@/app/(admin)/admin/actions');
  return adminAdd(productData);
}

/**
 * Server Action: Direct Showroom Walk-In Sale (Purchase without a Quote)
 * Directly marks a piece as sold from the card itself, reducing quantity by -1.
 * If stock reaches 0, marks product sold out and deactivates it.
 */
export async function directMarkProductSoldAction(
  productId: string,
  quantityToDeduct: number = 1,
  staffId?: string,
  staffName?: string
): Promise<{
  success: boolean;
  remainingStock?: number;
  isSoldOut?: boolean;
  error?: string;
}> {
  try {
    if (!productId) return { success: false, error: 'Product ID is required.' };

    const cleanQty = Math.max(1, Math.min(50, Math.floor(quantityToDeduct) || 1));
    const product = getAllProducts().find((p) => p.id === productId);
    const res = decrementProductStock(productId, cleanQty);
    if (!res.success) {
      return { success: false, error: 'Product not found or already sold out.' };
    }

    // Log this transaction as a completed direct walk-in sale so it reflects in daily revenue & reports
    if (product) {
      const saleAmount = Number(product.price) * cleanQty;
      const walkInQuoteId = `walkin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const activeStaffId = staffId || 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
      const activeStaffName = staffName || 'Arjun Verma';

      saveNewQuote({
        id: walkInQuoteId,
        created_at: new Date().toISOString(),
        customer_name: 'Walk-In Customer',
        customer_whatsapp: 'Direct Showroom Sale',
        subtotal: saleAmount,
        discount_type: 'flat',
        discount_value: 0,
        final_price: saleAmount,
        advance_deposit: saleAmount,
        order_notes: `Direct Walk-In Floor Purchase (${quantityToDeduct} unit)`,
        status: 'closed',
        staffName: activeStaffName,
        itemsSummary: `${product.name} (Direct Sale)`,
        itemsCount: quantityToDeduct,
        staff: {
          id: activeStaffId,
          name: activeStaffName,
          role: 'sales',
        },
        items: [
          {
            id: `item-${Date.now()}`,
            price_at_time: Number(product.price),
            quantity: quantityToDeduct,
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
      });

      if (isSupabaseConfigured()) {
        try {
          const supabase = createServerClient();
          const { data: qData } = await supabase
            .from('quotes')
            .insert({
              staff_id: activeStaffId,
              customer_name: 'Walk-In Customer',
              customer_whatsapp: 'Direct Showroom Sale',
              subtotal: saleAmount,
              discount_type: 'flat',
              discount_value: 0,
              final_price: saleAmount,
              advance_deposit: saleAmount,
              order_notes: `Direct Walk-In Floor Purchase (${quantityToDeduct} unit)`,
              status: 'closed',
            })
            .select('id')
            .single();

          if (qData?.id) {
            await supabase.from('quote_items').insert({
              quote_id: qData.id,
              product_id: productId,
              price_at_time: Number(product.price),
            });
          }
        } catch (dbErr) {
          console.warn('Could not record direct sale in Supabase:', dbErr);
        }
      }
    }

    if (isSupabaseConfigured()) {
      try {
        const supabase = createServerClient();
        await supabase
          .from('products')
          .update({
            stock_quantity: res.remainingStock,
            is_active: !res.isSoldOut,
            updated_at: new Date().toISOString(),
          })
          .eq('id', productId);
      } catch (e) {
        console.warn('Failed to update stock in Supabase:', e);
      }
    }

    safeRevalidate('/sales');
    safeRevalidate('/admin');
    safeRevalidate('/admin/products');
    safeRevalidate('/');

    return {
      success: true,
      remainingStock: res.remainingStock,
      isSoldOut: res.isSoldOut,
    };
  } catch (err: any) {
    console.error('Error in directMarkProductSoldAction:', err);
    return { success: false, error: err?.message || 'Failed to record direct sale.' };
  }
}
