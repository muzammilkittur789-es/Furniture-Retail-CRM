'use server';

import {
  StaffSession,
  QuoteStatus,
  StaffRole,
  Product,
  FollowUpLead,
  FollowUpStatus,
  StaffMember,
} from '@/lib/types/database';
import { revalidatePath } from 'next/cache';
import {
  dbGetShowroomBySlug,
  dbVerifyPin,
  dbGetAllStaff,
  dbCreateStaff,
  dbUpdateStaffPin,
  dbUpdateStaffMember,
  dbToggleStaffStatus,
  dbDeleteStaff,
  dbAddProduct,
  dbUpdateProduct,
  dbDeleteProduct,
  dbToggleProductActive,
  dbRestockProduct,
  dbUpdateQuoteAndFollowUpStatus,
  dbDeleteQuoteAndFollowUp,
  dbAssignQuoteToStaff,
  dbGetAllFollowUps,
  dbUpdateFollowUpStatus,
  dbUpdateShowroomBranding,
  dbSaveShowroomEncryptedVaultKey,
} from '@/lib/store/db';
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  getScopedRateLimitKey,
} from '@/lib/security/rate-limit';
import {
  setAdminSessionCookie,
  clearAdminSessionCookie,
  assertServerAdminSession,
} from '@/lib/security/session';

function safeRevalidatePath(path: string, type?: 'page' | 'layout') {
  try {
    if (type) revalidatePath(path, type);
    else revalidatePath(path);
  } catch {
    // Gracefully bypass if called outside active Next.js HTTP request cycle (e.g. in test runner)
  }
}

export async function verifyAdminPin(
  pin: string
): Promise<{ success: boolean; staff?: StaffSession; error?: string }> {
  try {
    if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      return { success: false, error: 'Admin PIN must be exactly 4 digits.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const rateKey = await getScopedRateLimitKey('admin_terminal', showroom.id);
    const rateCheck = checkRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return {
        success: false,
        error: `Admin access locked due to repeated unauthorized attempts. Please retry in ${rateCheck.retryAfterSeconds} seconds.`,
      };
    }

    const res = await dbVerifyPin(pin, showroom.id, true);

    if (res.success && res.staff) {
      resetRateLimit(rateKey);
      await setAdminSessionCookie(res.staff, showroom.id);
      return res;
    }

    const failRecord = recordFailedAttempt(rateKey);
    if (failRecord.isLocked) {
      return {
        success: false,
        error: `Too many incorrect attempts. Admin portal locked for ${failRecord.retryAfterSeconds} seconds.`,
      };
    }

    return {
      success: false,
      error: res.error || 'Unauthorized. The entered PIN does not have Admin privileges.',
    };
  } catch (err) {
    console.error('Error verifying admin PIN:', err);
    return { success: false, error: 'Failed to verify admin security credentials.' };
  }
}

export async function logoutAdminAction(): Promise<{ success: boolean }> {
  await clearAdminSessionCookie();
  return { success: true };
}

export async function deleteQuoteRecordAction(
  quoteId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!quoteId) {
      return { success: false, error: 'Missing quote identifier.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbDeleteQuoteAndFollowUp(quoteId, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to erase customer record.' };
    }

    safeRevalidatePath('/admin');
    safeRevalidatePath('/sales');
    return { success: true };
  } catch (err) {
    console.error('Error in deleteQuoteRecordAction:', err);
    return { success: false, error: 'Failed to erase customer record.' };
  }
}

export async function updateQuoteStatus(
  quoteId: string,
  newStatus: QuoteStatus
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!quoteId || !newStatus) {
      return { success: false, error: 'Missing quote identifier or status.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbUpdateQuoteAndFollowUpStatus(quoteId, newStatus, undefined, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to update quote status.' };
    }

    safeRevalidatePath('/admin');
    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/admin/analytics');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error in updateQuoteStatus:', err);
    return { success: false, error: 'Failed to update quote status.' };
  }
}

export async function toggleProductStockStatus(
  productId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!productId) {
      return { success: false, error: 'Missing product identifier.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbToggleProductActive(productId, isActive, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to update product stock status.' };
    }

    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error in toggleProductStockStatus:', err);
    return { success: false, error: 'Failed to update product stock status.' };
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
}): Promise<{ success: boolean; product?: Product; error?: string }> {
  try {
    if (!productData.name || !productData.price || !productData.material || !productData.dimensions) {
      return {
        success: false,
        error: 'Please fill in all furniture details (Name, Price, Material, Dimensions).',
      };
    }

    const cleanName = productData.name.trim().slice(0, 100);
    const cleanPrice = Math.max(0, Number(productData.price) || 0);
    const cleanStock = Math.max(1, Math.min(999, parseInt(String(productData.stock_quantity || 1)) || 1));

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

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

    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/sales');

    return { success: true, product: res.product };
  } catch (err) {
    console.error('Error adding product:', err);
    return { success: false, error: 'Failed to add new furniture product.' };
  }
}

export async function updateProductStockAction(
  productId: string,
  productData: {
    name?: string;
    price?: number;
    material?: string;
    dimensions?: string;
    more_info?: string;
    image_url?: string;
    category?: string;
    is_active?: boolean;
    stock_quantity?: number;
  }
): Promise<{ success: boolean; product?: Product; error?: string }> {
  try {
    if (!productId) {
      return { success: false, error: 'Missing product ID.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbUpdateProduct(productId, productData, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Product not found in stock.' };
    }

    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/sales');

    return { success: true, product: res.product };
  } catch (err) {
    console.error('Error updating product:', err);
    return { success: false, error: 'Failed to update furniture piece.' };
  }
}

export async function deleteProductStockAction(
  productId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!productId) {
      return { success: false, error: 'Missing product ID.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbDeleteProduct(productId, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to delete product.' };
    }

    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error deleting product:', err);
    return { success: false, error: 'Failed to delete furniture piece.' };
  }
}

export async function restockProductStockAction(
  productId: string,
  quantityToAdd: number
): Promise<{ success: boolean; newStock?: number; error?: string }> {
  try {
    if (!productId || quantityToAdd <= 0) {
      return { success: false, error: 'Invalid product or restock quantity.' };
    }

    const cleanQty = Math.max(1, Math.min(500, Math.floor(quantityToAdd) || 1));
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbRestockProduct(productId, cleanQty, showroom.id);

    safeRevalidatePath('/admin/products');
    safeRevalidatePath('/sales');
    safeRevalidatePath('/');

    return { success: res.success, newStock: res.newStock, error: res.error };
  } catch (err) {
    console.error('Error restocking product:', err);
    return { success: false, error: 'Failed to restock furniture piece.' };
  }
}

/* =====================================================================
 * PENDING FOLLOW-UPS ACTIONS
 * ===================================================================== */

export async function getStaffFollowUpsAction(staffId: string): Promise<{
  success: boolean;
  leads: FollowUpLead[];
  error?: string;
}> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, leads: [], error: auth.error };
    }
    const all = await dbGetAllFollowUps(showroom.id);
    const filtered = all.filter((f) => f.assignedStaffId === staffId);
    return { success: true, leads: filtered };
  } catch (err) {
    console.error('Error getting follow-ups:', err);
    return { success: false, leads: [], error: 'Failed to fetch follow-ups.' };
  }
}

export async function updateFollowUpStatusAction(
  leadId: string,
  newStatus: FollowUpStatus,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbUpdateFollowUpStatus(leadId, newStatus, notes, showroom.id);
    if (!res.success) {
      return { success: false, error: res.error || 'Follow-up lead not found.' };
    }

    safeRevalidatePath('/sales');
    safeRevalidatePath('/admin');

    return { success: true };
  } catch (err) {
    console.error('Error updating follow up:', err);
    return { success: false, error: 'Failed to update follow-up.' };
  }
}

export async function assignFollowUpLeadAction(
  leadData: Partial<FollowUpLead>
): Promise<{ success: boolean; lead?: FollowUpLead; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbAssignQuoteToStaff(
      leadData.quoteId || leadData.id || `quote-${Date.now()}`,
      leadData.assignedStaffId || '',
      leadData.assignedStaffName || 'Showroom Staff',
      leadData.customerWhatsapp || '',
      leadData.itemsSummary || 'Furniture Consultation',
      Number(leadData.quotedAmount || 0),
      leadData.customerName,
      leadData.orderNotes,
      leadData.advanceDeposit,
      showroom.id
    );
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to assign lead.' };
    }
    safeRevalidatePath('/sales');
    safeRevalidatePath('/admin');
    return { success: true };
  } catch (err) {
    console.error('Error assigning lead:', err);
    return { success: false, error: 'Failed to assign lead.' };
  }
}

export async function assignQuoteToStaffAction(
  quoteId: string,
  staffId: string,
  staffName: string,
  customerWhatsapp: string,
  itemsSummary: string,
  quotedAmount: number,
  customerName?: string,
  orderNotes?: string,
  advanceDeposit?: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbAssignQuoteToStaff(
      quoteId,
      staffId,
      staffName,
      customerWhatsapp,
      itemsSummary,
      quotedAmount,
      customerName,
      orderNotes,
      advanceDeposit,
      showroom.id
    );

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to assign salesperson.' };
    }

    safeRevalidatePath('/admin');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error assigning quote to staff:', err);
    return { success: false, error: 'Failed to assign quote to salesperson.' };
  }
}

/* =====================================================================
 * SALES STAFF CREDENTIALS MANAGEMENT ACTIONS
 * ===================================================================== */

export async function getStaffListAction(): Promise<{
  success: boolean;
  staff: StaffMember[];
  error?: string;
}> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, staff: [], error: auth.error };
    }
    const list = (await dbGetAllStaff(showroom.id)).map((s) => ({ ...s, pin: '••••' }));
    return { success: true, staff: list };
  } catch (err) {
    console.error('Error fetching staff list:', err);
    return { success: false, staff: [], error: 'Failed to load staff list.' };
  }
}

export async function createStaffAction(
  name: string,
  pin: string,
  role: StaffRole = 'sales'
): Promise<{ success: boolean; staff?: StaffMember; error?: string }> {
  try {
    if (!name || name.trim().length < 2) {
      return { success: false, error: 'Please enter a valid staff name (at least 2 letters).' };
    }

    const cleanPin = pin.trim();
    if (!cleanPin || cleanPin.length !== 4 || !/^\d{4}$/.test(cleanPin)) {
      return { success: false, error: 'PIN must be exactly 4 digits (e.g. 1111).' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbCreateStaff(name.trim().slice(0, 80), cleanPin, role, showroom.id);

    if (!res.success) {
      return res;
    }

    safeRevalidatePath('/admin/staff');
    safeRevalidatePath('/sales');

    return res;
  } catch (err) {
    console.error('Error creating staff member:', err);
    return { success: false, error: 'Failed to create staff member.' };
  }
}

export async function updateStaffPinAction(
  id: string,
  newPin: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanPin = newPin.trim();
    if (!cleanPin || cleanPin.length !== 4 || !/^\d{4}$/.test(cleanPin)) {
      return { success: false, error: 'PIN must be exactly 4 digits.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbUpdateStaffPin(id, cleanPin, showroom.id);

    if (!res.success) {
      return res;
    }

    safeRevalidatePath('/admin/staff');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error updating staff PIN:', err);
    return { success: false, error: 'Failed to update staff PIN.' };
  }
}

export async function updateStaffDetailsAction(
  id: string,
  name: string,
  pin: string
): Promise<{ success: boolean; staff?: StaffMember; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbUpdateStaffMember(id, name, pin, showroom.id);
    if (!res.success) {
      return res;
    }

    safeRevalidatePath('/admin/staff');
    safeRevalidatePath('/sales');

    return res;
  } catch (err: any) {
    console.error('Error updating staff details:', err);
    return { success: false, error: err.message || 'Failed to update staff details.' };
  }
}

export async function toggleStaffStatusAction(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbToggleStaffStatus(id, isActive, showroom.id);
    if (!res.success) {
      return res;
    }

    safeRevalidatePath('/admin/staff');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error toggling staff status:', err);
    return { success: false, error: 'Failed to update staff status.' };
  }
}

export async function deleteStaffAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }
    const res = await dbDeleteStaff(id, showroom.id);
    if (!res.success) {
      return res;
    }

    safeRevalidatePath('/admin/staff');
    safeRevalidatePath('/sales');

    return { success: true };
  } catch (err) {
    console.error('Error deleting staff member:', err);
    return { success: false, error: 'Failed to delete staff member.' };
  }
}

export async function dispatchTest10pmReportAction(): Promise<{
  success: boolean;
  result: any;
  message: string;
}> {
  const showroom = await dbGetShowroomBySlug();
  const auth = await assertServerAdminSession(showroom.id);
  if (!auth.ok) {
    return { success: false, result: { error: auth.error }, message: auth.error };
  }
  const { dispatchDaily10pmWhatsAppReport } = await import('@/lib/whatsapp/twilio');
  return dispatchDaily10pmWhatsAppReport(showroom);
}

/**
 * Saves the client-side PBKDF2-wrapped Recovery Envelope (never plaintext DEK)
 * for the authenticated showroom owner.
 */
export async function saveShowroomVaultKeyAction(
  encryptedVaultKey: string,
  vaultSalt: string,
  onlyIfUnset: boolean = false
): Promise<{ success: boolean; alreadySet?: boolean; error?: string }> {
  try {
    if (
      !encryptedVaultKey ||
      !encryptedVaultKey.startsWith('wrap1:') ||
      encryptedVaultKey.length > 1024 ||
      !vaultSalt ||
      vaultSalt.length > 256
    ) {
      return { success: false, error: 'Invalid wrapped vault key format.' };
    }

    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbSaveShowroomEncryptedVaultKey(
      showroom.id,
      encryptedVaultKey,
      vaultSalt,
      onlyIfUnset
    );
    if (!res.success) {
      return { success: false, error: res.error || 'Failed to save privacy vault envelope.' };
    }

    safeRevalidatePath('/admin');
    safeRevalidatePath('/sales');
    return { success: true, alreadySet: res.alreadySet };
  } catch (err: any) {
    console.error('Error saving encrypted vault key:', err);
    return { success: false, error: err?.message || 'Failed to save privacy vault envelope.' };
  }
}

export async function updateShowroomBrandingAction(input: {
  logoUrl?: string | null;
  signatureUrl?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
}): Promise<{ success: boolean; showroom?: any; error?: string }> {
  try {
    const showroom = await dbGetShowroomBySlug();
    const auth = await assertServerAdminSession(showroom.id);
    if (!auth.ok) {
      return { success: false, error: auth.error };
    }

    const res = await dbUpdateShowroomBranding(showroom.id, {
      logo_url: input.logoUrl,
      signature_url: input.signatureUrl,
      signatory_name: input.signatoryName?.slice(0, 80) ?? null,
      signatory_title: input.signatoryTitle?.slice(0, 80) ?? null,
    });

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to save showroom branding.' };
    }

    safeRevalidatePath('/admin', 'layout');
    safeRevalidatePath('/admin');
    safeRevalidatePath('/admin/branding');
    safeRevalidatePath('/sales');
    safeRevalidatePath(`/s/${showroom.slug}`);
    safeRevalidatePath('/');

    return { success: true, showroom: res.showroom };
  } catch (err: any) {
    console.error('Error updating showroom branding:', err);
    return { success: false, error: err?.message || 'Failed to save showroom branding.' };
  }
}
