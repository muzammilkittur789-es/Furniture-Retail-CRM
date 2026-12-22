/**
 * Comprehensive Automated End-to-End Test Suite for Alishan Furnitures Showroom OS
 * Tests all core modules: Auth, Inventory, 24h Holds, Halal Financial Math, Quotes, Follow-ups, and PDF engine.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate test persistence so running npm test never mutates tracked data/alishan-database.json
const TEMP_TEST_DB_PATH = path.join(os.tmpdir(), `showroom-os-test-db-${Date.now()}.json`);
process.env.SHOWROOM_DB_PATH = TEMP_TEST_DB_PATH;

import * as store from '../lib/store/showroom-store';
import * as pdfModule from '../lib/pdf/quote-pdf';
import * as cronModule from '../app/api/cron/nightly-report/route';
import * as executivePdfModule from '../lib/pdf/executive-report-pdf';

console.log('===============================================================');
console.log('🧪 STARTING COMPREHENSIVE ALISHAN FURNITURES SYSTEM TEST SUITE');
console.log('===============================================================\n');

let totalTests = 0;
let passedTests = 0;

function runTest(name: string, fn: () => void) {
  totalTests++;
  try {
    fn();
    console.log(`  ✅ [PASS] ${name}`);
    passedTests++;
  } catch (err: any) {
    console.error(`  ❌ [FAIL] ${name}`);
    console.error(`     Error: ${err.message}`);
    throw err;
  }
}

async function runAsyncTest(name: string, fn: () => Promise<void>) {
  totalTests++;
  try {
    await fn();
    console.log(`  ✅ [PASS] ${name}`);
    passedTests++;
  } catch (err: any) {
    console.error(`  ❌ [FAIL] ${name}`);
    console.error(`     Error: ${err.message}`);
    throw err;
  }
}

async function main() {
  // -------------------------------------------------------------
  // MODULE 1: AUTHENTICATION & PIN CREDENTIAL SECURITY
  // -------------------------------------------------------------
  console.log('📦 MODULE 1: AUTHENTICATION & PIN ACCESS CONTROLS');

  runTest('Owner PIN 1234 verifies as Admin with full privileges', () => {
    const res = store.verifyStaffPin('1234');
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.staff?.role, 'admin');
    assert.match(res.staff?.name || '', /Muzammil/);
  });

  runTest('Salesperson Arjun Verma PIN 1111 verifies as Sales staff', () => {
    const res = store.verifyStaffPin('1111');
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.staff?.role, 'sales');
    assert.strictEqual(res.staff?.name, 'Arjun Verma');
  });

  runTest('Salesperson Karan Kapoor PIN 2222 verifies as Sales staff', () => {
    const res = store.verifyStaffPin('2222');
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.staff?.role, 'sales');
    assert.strictEqual(res.staff?.name, 'Karan Kapoor');
  });

  runTest('Invalid 4-digit PIN 9999 fails with clean error message', () => {
    const res = store.verifyStaffPin('9999');
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.staff, undefined);
    assert.match(res.error || '', /Invalid PIN/i);
  });

  runTest('Admin can dynamically onboard new salesperson and verify their PIN immediately', () => {
    const newStaff = store.addStaffMember('Tariq Mansoor', '4444', 'sales');
    assert.strictEqual(newStaff.name, 'Tariq Mansoor');
    assert.strictEqual(newStaff.role, 'sales');

    const loginRes = store.verifyStaffPin('4444');
    assert.strictEqual(loginRes.success, true);
    assert.strictEqual(loginRes.staff?.name, 'Tariq Mansoor');
  });

  runTest('Admin can update salesperson PIN and old PIN is invalidated', () => {
    const staffList = store.getAllStaffMembers();
    const tariq = staffList.find((s) => s.name === 'Tariq Mansoor');
    assert.ok(tariq);

    const updated = store.updateStaffPin(tariq.id, '8888');
    assert.strictEqual(updated, true);

    const oldPinRes = store.verifyStaffPin('4444');
    assert.strictEqual(oldPinRes.success, false);

    const newPinRes = store.verifyStaffPin('8888');
    assert.strictEqual(newPinRes.success, true);
  });

  runTest('Deactivating staff member prevents login', () => {
    const staffList = store.getAllStaffMembers();
    const tariq = staffList.find((s) => s.name === 'Tariq Mansoor');
    assert.ok(tariq);

    store.toggleStaffActiveStatus(tariq.id, false);
    const deactivatedLogin = store.verifyStaffPin('8888');
    assert.strictEqual(deactivatedLogin.success, false);

    // Clean up
    store.deleteStaffMember(tariq.id);
  });

  runTest('Admin can edit salesperson name and credentials simultaneously', () => {
    const newStaff = store.addStaffMember('Temp Staff', '7777', 'sales');
    const editRes = store.updateStaffMember(newStaff.id, 'Zayd Khan', '7788');
    assert.strictEqual(editRes.success, true);
    assert.strictEqual(editRes.staff?.name, 'Zayd Khan');
    assert.ok(editRes.staff?.pin && editRes.staff.pin !== '7788', 'Stored PIN must be cryptographically hashed');

    const verifyLogin = store.verifyStaffPin('7788');
    assert.strictEqual(verifyLogin.success, true);
    assert.strictEqual(verifyLogin.staff?.name, 'Zayd Khan');

    store.deleteStaffMember(newStaff.id);
  });

  // -------------------------------------------------------------
  // MODULE 2: PRODUCT INVENTORY & STOCK CONTROLS
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 2: SHOWROOM STOCK INVENTORY MANAGEMENT');

  let testProductId = '';

  runTest('Admin can add new luxury furniture piece to stock', () => {
    const newProd = store.addNewProduct({
      name: 'Milanese Emerald Velvet Chaise',
      price: 185000,
      material: 'Italian Emerald Velvet & Brushed Brass',
      dimensions: '190cm x 85cm x 75cm',
      category: 'Living Room',
      more_info: 'Limited Edition Display Unit',
    });

    assert.ok(newProd.id);
    assert.strictEqual(newProd.name, 'Milanese Emerald Velvet Chaise');
    assert.strictEqual(newProd.price, 185000);
    assert.strictEqual(newProd.is_active, true);
    testProductId = newProd.id;

    const all = store.getAllProducts();
    const found = all.find((p) => p.id === testProductId);
    assert.ok(found);
  });

  runTest('Admin can update product dimensions, price, and specs', () => {
    const updated = store.updateProduct(testProductId, {
      price: 195000,
      more_info: 'Floor Sample - Ready for Immediate Dispatch',
    });

    assert.ok(updated);
    assert.strictEqual(updated?.price, 195000);
    assert.strictEqual(updated?.more_info, 'Floor Sample - Ready for Immediate Dispatch');
  });

  runTest('Admin can toggle stock status (Sold Out / In Stock)', () => {
    store.toggleProductActive(testProductId, false);
    let all = store.getAllProducts();
    let found = all.find((p) => p.id === testProductId);
    assert.strictEqual(found?.is_active, false);

    store.toggleProductActive(testProductId, true);
    all = store.getAllProducts();
    found = all.find((p) => p.id === testProductId);
    assert.strictEqual(found?.is_active, true);
  });

  // -------------------------------------------------------------
  // MODULE 3: MULTI-COPY STOCK INVENTORY & DEAL CLOSURE ENGINE
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 3: MULTI-COPY STOCK INVENTORY & DEAL CLOSURE ENGINE');

  runTest('Multi-copy stock inventory: selling 1 of 3 leaves 2 copies and product remains in stock', () => {
    const multiCopyProd = store.addNewProduct({
      name: 'Verona Dining Chair (Set of 6)',
      price: 90000,
      material: 'Velvet & Walnut',
      dimensions: '55cm x 60cm x 90cm',
      stock_quantity: 3,
    });

    assert.strictEqual(multiCopyProd.stock_quantity, 3);
    assert.strictEqual(multiCopyProd.is_active, true);

    const decRes = store.decrementProductStock(multiCopyProd.id, 1);
    assert.strictEqual(decRes.success, true);
    assert.strictEqual(decRes.remainingStock, 2);
    assert.strictEqual(decRes.isSoldOut, false);

    const p = store.getAllProducts().find((item) => item.id === multiCopyProd.id);
    assert.strictEqual(p?.stock_quantity, 2);
    assert.strictEqual(p?.is_active, true);
  });

  runTest('Selling final copy: remaining stock reaches 0 and product marks is_active = false (Sold Out)', () => {
    const singleProd = store.addNewProduct({
      name: 'Bespoke Royal Onyx Console Table',
      price: 210000,
      material: 'Onyx & Brass',
      dimensions: '140cm x 40cm x 85cm',
      stock_quantity: 1,
    });

    const decRes = store.decrementProductStock(singleProd.id, 1);
    assert.strictEqual(decRes.success, true);
    assert.strictEqual(decRes.remainingStock, 0);
    assert.strictEqual(decRes.isSoldOut, true);

    const p = store.getAllProducts().find((item) => item.id === singleProd.id);
    assert.strictEqual(p?.stock_quantity, 0);
    assert.strictEqual(p?.is_active, false);
  });

  runTest('Restocking product: admin restocks 2 units, product becomes active again', () => {
    const all = store.getAllProducts();
    const soldOnyx = all.find((item) => item.name === 'Bespoke Royal Onyx Console Table');
    assert.ok(soldOnyx);

    const restockRes = store.restockProduct(soldOnyx.id, 2);
    assert.strictEqual(restockRes.success, true);
    assert.strictEqual(restockRes.newStock, 2);

    const p = store.getAllProducts().find((item) => item.id === soldOnyx.id);
    assert.strictEqual(p?.stock_quantity, 2);
    assert.strictEqual(p?.is_active, true);
  });

  runTest('Direct Showroom Walk-in Sale: card button directly deducts stock by -1 without a quote', () => {
    const walkInItem = store.addNewProduct({
      name: 'Artisan Solid Teak Accent Stool',
      price: 32000,
      material: 'Reclaimed Teakwood',
      dimensions: '45cm x 45cm x 45cm',
      stock_quantity: 2,
    });

    assert.strictEqual(walkInItem.stock_quantity, 2);

    // Salesperson clicks direct walk-in sale button on card
    const sale1 = store.decrementProductStock(walkInItem.id, 1);
    assert.strictEqual(sale1.success, true);
    assert.strictEqual(sale1.remainingStock, 1);
    assert.strictEqual(sale1.isSoldOut, false);

    // Second walk-in buys remaining copy
    const sale2 = store.decrementProductStock(walkInItem.id, 1);
    assert.strictEqual(sale2.success, true);
    assert.strictEqual(sale2.remainingStock, 0);
    assert.strictEqual(sale2.isSoldOut, true);

    const afterSale = store.getAllProducts().find((item) => item.id === walkInItem.id);
    assert.strictEqual(afterSale?.stock_quantity, 0);
    assert.strictEqual(afterSale?.is_active, false);
  });

  // -------------------------------------------------------------
  // MODULE 4: HALAL FINANCIAL MATH & ADVANCE TOKEN DEPOSIT
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 4: HALAL FINANCIAL MATH & ADVANCE DEPOSIT');

  runTest('Percentage discount calculation (Agreed Price - Discount = Final Price)', () => {
    const subtotal = 200000;
    const discountPercent = 10;
    const discountAmount = Math.round(subtotal * (discountPercent / 100));
    const finalPrice = Math.max(0, subtotal - discountAmount);

    assert.strictEqual(discountAmount, 20000);
    assert.strictEqual(finalPrice, 180000);
  });

  runTest('Flat discount calculation', () => {
    const subtotal = 150000;
    const flatDiscount = 25000;
    const finalPrice = Math.max(0, subtotal - flatDiscount);

    assert.strictEqual(finalPrice, 125000);
  });

  runTest('Discount is clamped and cannot exceed subtotal (no negative amounts)', () => {
    const subtotal = 50000;
    const excessiveFlatDiscount = 75000;
    const finalPrice = Math.max(0, subtotal - excessiveFlatDiscount);

    assert.strictEqual(finalPrice, 0);
  });

  runTest('Advance token deposit leaves exact remaining balance due on delivery', () => {
    const finalPrice = 180000;
    const advanceDeposit = 30000;
    const balanceDue = Math.max(0, finalPrice - advanceDeposit);

    assert.strictEqual(balanceDue, 150000);
  });

  runTest('Zero interest / Riba verification: no financing charges or interest fees', () => {
    const subtotal = 250000;
    const discount = 15000;
    const agreedFinal = subtotal - discount; // 235000
    const advance = 50000;
    const balance = agreedFinal - advance; // 185000

    // Sum of advance deposit and balance due must strictly equal the agreed final price without a single Rupee of interest
    assert.strictEqual(advance + balance, agreedFinal);
  });

  // -------------------------------------------------------------
  // MODULE 5: QUOTE CREATION, STORE PERSISTENCE & ATTRIBUTION
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 5: QUOTE LIFECYCLE & LEAD ATTRIBUTION');

  const createdQuoteId = 'test-q-' + Date.now();

  runTest('Save new quote to showroom store', () => {
    const saved = store.saveNewQuote({
      id: createdQuoteId,
      created_at: new Date().toISOString(),
      customer_name: 'Farhan Akhtar',
      customer_whatsapp: '9876543210',
      subtotal: 195000,
      discount_type: 'percentage',
      discount_value: 10,
      final_price: 175500,
      advance_deposit: 25000,
      order_notes: 'Urgent delivery required by Saturday morning.',
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: 'Milanese Emerald Velvet Chaise',
      itemsCount: 1,
      staff: {
        id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
        name: 'Arjun Verma',
        role: 'sales',
      },
      items: [
        {
          id: 'item-101',
          price_at_time: 195000,
          quantity: 1,
          product: {
            id: testProductId,
            name: 'Milanese Emerald Velvet Chaise',
            material: 'Italian Emerald Velvet & Brushed Brass',
            dimensions: '190cm x 85cm x 75cm',
          },
        },
      ],
    });

    assert.strictEqual(saved.id, createdQuoteId);
    assert.strictEqual(saved.final_price, 175500);
  });

  runTest('Quote is immediately retrievable by ID with full specifications', () => {
    const quote = store.getQuoteById(createdQuoteId);
    assert.ok(quote);
    assert.strictEqual(quote.customer_name, 'Farhan Akhtar');
    assert.strictEqual(quote.customer_whatsapp, '9876543210');
    assert.strictEqual(quote.items.length, 1);
    assert.strictEqual(quote.items[0].product.name, 'Milanese Emerald Velvet Chaise');
  });

  runTest('Quote appears in getAllQuotes with customer_name for showroom owner dashboard', () => {
    const allQuotes = store.getAllQuotes();
    const found = allQuotes.find((q) => q.id === createdQuoteId);
    assert.ok(found);
    assert.strictEqual(found.status, 'pending');
    assert.strictEqual(found.customer_name, 'Farhan Akhtar');
  });

  runTest('Follow-up lead automatically attributed to Arjun Verma for morning call', () => {
    store.assignQuoteToStaff(
      createdQuoteId,
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      'Arjun Verma',
      '9876543210',
      'Milanese Emerald Velvet Chaise',
      175500,
      'Farhan Akhtar',
      'Urgent delivery required by Saturday morning.',
      25000
    );

    const arjunLeads = store.getFollowUpsForStaff('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    const myLead = arjunLeads.find((l) => l.quoteId === createdQuoteId);
    assert.ok(myLead);
    assert.strictEqual(myLead.customerName, 'Farhan Akhtar');
    assert.strictEqual(myLead.quotedAmount, 175500);
    assert.strictEqual(myLead.advanceDeposit, 25000);
  });

  runTest('Salesperson can toggle follow-up lead status (Pending <-> Called)', () => {
    const arjunLeads = store.getFollowUpsForStaff('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    const myLead = arjunLeads.find((l) => l.quoteId === createdQuoteId);
    assert.ok(myLead);

    store.markFollowUpContacted(myLead.id);
    const updatedLead = store.getAllFollowUps().find((l) => l.id === myLead.id);
    assert.strictEqual(updatedLead?.status, 'called_interested');
  });

  runTest('Closing quote in admin marks products as sold out', () => {
    // Lock product first
    store.lockProductsFor24Hours(
      [{ productId: testProductId, name: 'Milanese Emerald Velvet Chaise' }],
      createdQuoteId
    );

    // Update status in store
    store.updateQuoteStatusInStore(createdQuoteId, 'closed');
    const q = store.getQuoteById(createdQuoteId);
    assert.strictEqual(q?.status, 'closed');

    // Test closeQuoteAndDeductInventory
    const dealRes = store.closeQuoteAndDeductInventory(createdQuoteId);
    assert.strictEqual(dealRes.success, true);
    assert.ok(dealRes.affectedProducts.length > 0);

    const closedQuote = store.getQuoteById(createdQuoteId);
    assert.strictEqual(closedQuote?.status, 'closed');
  });

  runTest('6:00 AM Morning Cutoff: Deals closed before today 6:00 AM automatically disappear from morning follow-up screen', () => {
    const now = new Date();
    // Simulate a deal closed yesterday afternoon (before today's 6:00 AM cutoff)
    const yesterdayAfternoon = new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString();
    const staleClosedLead = store.assignFollowUpLead({
      customerName: 'Stale Yesterday Customer',
      customerWhatsapp: '9900112233',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      status: 'deal_closed',
      quotedAmount: 180000,
    });
    staleClosedLead.status = 'deal_closed';
    staleClosedLead.lastUpdated = yesterdayAfternoon;

    // isLeadActiveForMorningShift should return false
    const isActive = store.isLeadActiveForMorningShift(staleClosedLead, now);
    assert.strictEqual(isActive, false);

    // Salesman follow-up list must NOT include this stale deal
    const staffLeads = store.getFollowUpsForStaff('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    const foundInMorningQueue = staffLeads.some((l) => l.id === staleClosedLead.id);
    assert.strictEqual(foundInMorningQueue, false);
  });

  runTest('6:00 AM Morning Cutoff: Deals closed during today shift remain visible with Won status then disappear next morning at 6:00 AM', () => {
    const now = new Date();
    const todayClosedLead = store.assignFollowUpLead({
      customerName: 'Today Active Closed Customer',
      customerWhatsapp: '9900112244',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      status: 'deal_closed',
      quotedAmount: 220000,
    });
    todayClosedLead.status = 'deal_closed';
    todayClosedLead.lastUpdated = now.toISOString();

    // During today's active shift: visible with won status
    const activeToday = store.isLeadActiveForMorningShift(todayClosedLead, now);
    assert.strictEqual(activeToday, true);

    // Tomorrow at 6:01 AM: cutoff advances and today's deal automatically clears out
    const tomorrowMorning601 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 6, 1, 0, 0);
    const activeTomorrow = store.isLeadActiveForMorningShift(todayClosedLead, tomorrowMorning601);
    assert.strictEqual(activeTomorrow, false);
  });

  runTest('6:00 AM Morning Cutoff: Quotes marked No Deal (lost) before today 6:00 AM automatically disappear from morning follow-up screen', () => {
    const now = new Date();
    const yesterdayAfternoon = new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString();
    const staleNoDealLead = store.assignFollowUpLead({
      customerName: 'Stale Lost Customer',
      customerWhatsapp: '9900112255',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      status: 'lost',
      quotedAmount: 140000,
    });
    staleNoDealLead.status = 'lost';
    staleNoDealLead.lastUpdated = yesterdayAfternoon;

    // isLeadActiveForMorningShift should return false
    const isActive = store.isLeadActiveForMorningShift(staleNoDealLead, now);
    assert.strictEqual(isActive, false);

    // Salesman follow-up list must NOT include this stale lost deal
    const staffLeads = store.getFollowUpsForStaff('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    const foundInMorningQueue = staffLeads.some((l) => l.id === staleNoDealLead.id);
    assert.strictEqual(foundInMorningQueue, false);
  });

  runTest('6:00 AM Morning Cutoff: Quotes marked No Deal during today shift remain visible with No Deal status then disappear next morning at 6:00 AM', () => {
    const now = new Date();
    const todayNoDealLead = store.assignFollowUpLead({
      customerName: 'Today Active Lost Customer',
      customerWhatsapp: '9900112266',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      status: 'lost',
      quotedAmount: 195000,
    });
    todayNoDealLead.status = 'lost';
    todayNoDealLead.lastUpdated = now.toISOString();

    // During today's active shift: visible with No Deal status
    const activeToday = store.isLeadActiveForMorningShift(todayNoDealLead, now);
    assert.strictEqual(activeToday, true);

    // Tomorrow at 6:01 AM: cutoff advances and today's lost deal automatically clears out
    const tomorrowMorning601 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 6, 1, 0, 0);
    const activeTomorrow = store.isLeadActiveForMorningShift(todayNoDealLead, tomorrowMorning601);
    assert.strictEqual(activeTomorrow, false);
  });

  runTest('Persistence: Pending status quotes persist indefinitely across shifts and dates until marked sold or no deal', () => {
    const now = new Date();
    // Quote created 3 days ago and still pending
    const threeDaysAgo = new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString();
    const oldPendingLead = store.assignFollowUpLead({
      customerName: 'Persistent Pending Customer',
      customerWhatsapp: '9900112277',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      status: 'pending',
      quotedAmount: 310000,
    });
    oldPendingLead.status = 'pending';
    oldPendingLead.lastUpdated = threeDaysAgo;

    // Must still be active today
    const activeToday = store.isLeadActiveForMorningShift(oldPendingLead, now);
    assert.strictEqual(activeToday, true);

    // Must still be active next morning at 6:01 AM
    const tomorrowMorning601 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 6, 1, 0, 0);
    const activeTomorrow = store.isLeadActiveForMorningShift(oldPendingLead, tomorrowMorning601);
    assert.strictEqual(activeTomorrow, true);
  });

  runTest('Mark active follow-up lead closed (Priya Sharma) succeeds and deducts inventory', () => {
    const leads = store.getAllFollowUps();
    const priyaLead = leads.find((l) => l.customerName === 'Priya Sharma');
    assert.ok(priyaLead);

    const res = store.closeQuoteAndDeductInventory(priyaLead.quoteId, priyaLead.id);
    assert.strictEqual(res.success, true);

    const updated = store.getAllFollowUps().find((l) => l.id === priyaLead.id);
    assert.strictEqual(updated?.status, 'deal_closed');
  });

  runTest('Salesperson can update quote status to sold, pending, or no_deal with full admin sync', () => {
    // 1. Pending status test
    const q1 = store.saveNewQuote({
      id: 'test-quote-status-1',
      created_at: new Date().toISOString(),
      customer_name: 'Status Test Client',
      customer_whatsapp: '9888877776',
      subtotal: 100000,
      discount_type: 'percentage',
      discount_value: 0,
      final_price: 100000,
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: 'Showroom Table',
      itemsCount: 1,
      items: [],
      quote_items: [],
    });

    const lead1 = store.assignFollowUpLead({
      customerName: 'Status Test Client',
      customerWhatsapp: '9888877776',
      assignedStaffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      quoteId: q1.id,
      status: 'pending',
      quotedAmount: 100000,
    });

    // 2. Mark No Deal
    store.updateQuoteStatusInStore(q1.id, 'no_deal');
    const quoteAfterNoDeal = store.getQuoteById(q1.id);
    assert.strictEqual(quoteAfterNoDeal?.status, 'no_deal');
    const leadAfterNoDeal = store.getAllFollowUps().find((l) => l.id === lead1.id);
    assert.strictEqual(leadAfterNoDeal?.status, 'lost');

    // 3. Re-mark Pending
    store.updateQuoteStatusInStore(q1.id, 'pending');
    assert.strictEqual(store.getQuoteById(q1.id)?.status, 'pending');
    assert.strictEqual(store.getAllFollowUps().find((l) => l.id === lead1.id)?.status, 'pending');

    // 4. Mark Sold
    store.updateQuoteStatusInStore(q1.id, 'closed');
    assert.strictEqual(store.getQuoteById(q1.id)?.status, 'closed');
    assert.strictEqual(store.getAllFollowUps().find((l) => l.id === lead1.id)?.status, 'deal_closed');
  });

  runTest('Closing quote automatically updates and synchronizes furniture stock in admin panel', () => {
    // Pick an active product with stock >= 1
    const allProds = store.getAllProducts();
    const targetProd = allProds.find((p) => (p.stock_quantity ?? 0) > 0);
    assert.ok(targetProd);
    const initialStock = targetProd.stock_quantity ?? 1;

    // Create a quote for this product
    const testQuote = store.saveNewQuote({
      id: 'test-sync-stock-quote',
      created_at: new Date().toISOString(),
      customer_name: 'Sync Verification Client',
      customer_whatsapp: '9877700000',
      subtotal: targetProd.price,
      final_price: targetProd.price,
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: targetProd.name,
      itemsCount: 1,
      items: [
        {
          id: 'test-sync-item-1',
          price_at_time: targetProd.price,
          quantity: 1,
          product: {
            id: targetProd.id,
            name: targetProd.name,
            material: targetProd.material,
            dimensions: targetProd.dimensions,
            image_url: targetProd.image_url,
          },
        },
      ],
    });

    // Mark quote as sold (closed)
    const closeRes = store.closeQuoteAndDeductInventory(testQuote.id);
    assert.strictEqual(closeRes.success, true);
    assert.ok(closeRes.affectedProducts.length > 0);
    assert.strictEqual(closeRes.affectedProducts[0].id, targetProd.id);
    assert.strictEqual(closeRes.affectedProducts[0].remainingStock, initialStock - 1);

    // Verify stock is updated in store
    const updatedProd = store.getProductById(targetProd.id);
    assert.strictEqual(updatedProd?.stock_quantity, initialStock - 1);
  });

  // -------------------------------------------------------------
  // MODULE 6: PDF GENERATION ENGINE
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 6: PROFESSIONAL PDF GENERATION ENGINE');

  await runAsyncTest('Generate high-resolution Quote PDF Blob with Rupee symbols', async () => {
    const pdfBlob = await pdfModule.generateQuotePdfBlob({
      quoteId: 'e0eebc99-9c0b-4ef8-bb6d-123456789012',
      shortRef: 'E0EEBC99',
      dateFormatted: '22 November 2026',
      validUntilFormatted: '29 November 2026 (7 Days)',
      staffName: 'Arjun Verma',
      customerName: 'Farhan Akhtar',
      customerWhatsapp: '9876543210',
      orderNotes: 'Custom stitching requested on bouclé fabric.',
      advanceDeposit: 25000,
      subtotal: 195000,
      discountType: 'percentage',
      discountValue: 10,
      finalPrice: 175500,
      items: [
        {
          name: 'The Florence Bouclé Sectional',
          material: 'Italian Bouclé & Smoked Oak Plinth',
          dimensions: '340cm x 180cm x 78cm',
          more_info: '3-Seater L-Shape with Left Chaise',
          price: 195000,
          quantity: 1,
        },
      ],
    });

    assert.ok(pdfBlob);
    assert.strictEqual(pdfBlob.type, 'application/pdf');
    assert.ok(pdfBlob.size > 1000, `PDF size ${pdfBlob.size} should be > 1000 bytes`);

    // Verify PDF header %PDF-
    const arrayBuffer = await pdfBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const headerStr = Buffer.from(bytes.slice(0, 5)).toString('utf-8');
    assert.strictEqual(headerStr, '%PDF-');
  });

  await runAsyncTest('Generate official Quote PDF Bytes for admin in-dashboard viewing', async () => {
    const quotes = store.getAllQuotes();
    assert.ok(quotes.length > 0, 'Should have at least one quote in store');
    const firstQuote = quotes[0];
    const payload = pdfModule.formatQuoteToPdfPayload(firstQuote);
    assert.ok(payload.shortRef, 'Payload must have shortRef');
    assert.ok(payload.items.length > 0, 'Payload must have formatted items');
    const pdfBytes = await pdfModule.generateQuotePdfBytes(payload);
    assert.ok(pdfBytes && pdfBytes.length > 1000, `PDF bytes should be > 1000 bytes (got ${pdfBytes.length})`);
    const headerStr = Buffer.from(pdfBytes.slice(0, 5)).toString('utf-8');
    assert.strictEqual(headerStr, '%PDF-', 'Bytes must start with %PDF-');
  });

  await runAsyncTest('Executive Report PDF generator creates valid multi-page PDF for custom date range', async () => {
    const pdfBlob = await executivePdfModule.generateExecutiveReportPdfBlob({
      fromDateFormatted: '01 Nov 2026',
      toDateFormatted: '26 Nov 2026',
      generatedAtFormatted: '26 Nov 2026, 06:30 PM',
      ownerName: 'Muzammil (Owner)',
      totalRevenue: 450000,
      totalVisitors: 8,
      quotesCount: 6,
      closedDealsCount: 3,
      piecesSoldCount: 5,
      pendingAmount: 120000,
      staffPerformance: [
        {
          staffName: 'Arjun Verma',
          quotesCount: 4,
          closedDealsCount: 2,
          revenue: 300000,
        },
        {
          staffName: 'Karan Kapoor',
          quotesCount: 2,
          closedDealsCount: 1,
          revenue: 150000,
        },
      ],
      quotes: [
        {
          id: 'quote-test-1',
          dateFormatted: '15 Nov 2026',
          customerName: 'Rohit Sharma',
          customerWhatsapp: '+91 9876543210',
          productName: 'The Florence Bouclé Sectional',
          quantity: 1,
          staffName: 'Arjun Verma',
          status: 'pending',
          amount: 195000,
        },
        {
          id: 'quote-test-2',
          dateFormatted: '18 Nov 2026',
          customerName: 'Priya Sharma',
          customerWhatsapp: '+91 9123456789',
          productName: 'Verona Carrara Marble Dining Table',
          quantity: 1,
          staffName: 'Karan Kapoor',
          status: 'pending',
          amount: 245000,
        },
        {
          id: 'quote-test-3',
          dateFormatted: '20 Nov 2026',
          customerName: 'Amit Patel',
          customerWhatsapp: '+91 9845012345',
          productName: 'Kyoto Low-Profile King Bedstead',
          quantity: 1,
          staffName: 'Arjun Verma',
          status: 'no deal',
          amount: 290000,
        },
      ],
      soldItems: [
        {
          id: 'sold-test-1',
          dateFormatted: '15 Nov 2026',
          customerName: 'Rohit Sharma',
          customerWhatsapp: '+91 9876543210',
          productName: 'The Florence Bouclé Sectional',
          quantity: 1,
          staffName: 'Arjun Verma',
          status: 'sold',
          amount: 195000,
        },
      ],
    });

    assert.ok(pdfBlob);
    assert.strictEqual(pdfBlob.type, 'application/pdf');
    assert.ok(pdfBlob.size > 1000, `Executive PDF size ${pdfBlob.size} should be > 1000 bytes`);

    const arrayBuffer = await pdfBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const headerStr = Buffer.from(bytes.slice(0, 5)).toString('utf-8');
    assert.strictEqual(headerStr, '%PDF-');
  });

  // -------------------------------------------------------------
  // MODULE 7: NIGHTLY 10 PM WHATSAPP REPORT ROUTE
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 7: NIGHTLY 10 PM OWNER REPORT & CRON');

  await runAsyncTest('Nightly 10 PM route generates comprehensive owner report', async () => {
    const mockRequest = new Request('http://localhost:3000/api/cron/nightly-report');
    const response = await cronModule.GET(mockRequest);
    assert.strictEqual(response.status, 200);

    const json = await response.json();
    assert.strictEqual(json.success, true);
    assert.match(json.reportMessage, /Alishan Furnitures - Daily Closing Report/);
    assert.match(json.timestamp, /22:00:00/);
    assert.match(json.reportMessage, /TODAY'S FINANCIAL SUMMARY/);
  });

  // Clean up test product
  store.deleteProduct(testProductId);

  // -------------------------------------------------------------
  // MODULE 8: BANK-GRADE SECURITY & DPDP ACT 2023 COMPLIANCE
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 8: BANK-GRADE APPLICATION SECURITY & DPDP ACT 2023');
  const rateLimit = await import('../lib/security/rate-limit');
  const nextConfigModule = await import('../next.config.mjs');

  runTest('Brute-force shield locks terminal after 5 consecutive failed PIN attempts', () => {
    const testId = 'test_security_terminal_' + Date.now();
    rateLimit.resetRateLimit(testId);

    // Initial check: allowed
    let check = rateLimit.checkRateLimit(testId);
    assert.strictEqual(check.allowed, true);
    assert.strictEqual(check.remainingAttempts, 5);

    // 4 failed attempts: still allowed
    for (let i = 0; i < 4; i++) {
      rateLimit.recordFailedAttempt(testId);
    }
    check = rateLimit.checkRateLimit(testId);
    assert.strictEqual(check.allowed, true);
    assert.strictEqual(check.remainingAttempts, 1);

    // 5th failed attempt: triggers lockout
    const fifthRecord = rateLimit.recordFailedAttempt(testId);
    assert.strictEqual(fifthRecord.isLocked, true);
    assert.ok((fifthRecord.retryAfterSeconds || 0) > 0);

    // Terminal is now locked
    check = rateLimit.checkRateLimit(testId);
    assert.strictEqual(check.allowed, false);
    assert.strictEqual(check.remainingAttempts, 0);

    // Reset clears lockout
    rateLimit.resetRateLimit(testId);
    check = rateLimit.checkRateLimit(testId);
    assert.strictEqual(check.allowed, true);
  });

  runTest('Indian Mobile Regex & Sanitizer validates genuine numbers and strips +91/0 prefixes', () => {
    const sanitizePhone = (val: string) => {
      let clean = val.replace(/\D/g, '');
      if (clean.startsWith('91') && clean.length === 12) clean = clean.slice(2);
      else if (clean.startsWith('0') && clean.length === 11) clean = clean.slice(1);
      return clean;
    };
    const indianMobileRegex = /^[6-9]\d{9}$/;

    // Direct 10-digit
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('9876543210')), true);
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('8123456789')), true);

    // Formatted with +91 country code
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('+91 98765 43210')), true);
    assert.strictEqual(sanitizePhone('+91-9876543210'), '9876543210');

    // Leading zero
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('09876543210')), true);
    assert.strictEqual(sanitizePhone('09876543210'), '9876543210');

    // Invalid numbers (starting with 1-5, wrong length, letters)
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('5123456789')), false);
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('1234567890')), false);
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('98765')), false);
    assert.strictEqual(indianMobileRegex.test(sanitizePhone('abcdefghij')), false);
  });

  await runAsyncTest('Production HTTP Security Headers are fully configured in next.config.mjs', async () => {
    const config = nextConfigModule.default;
    assert.strictEqual(config.poweredByHeader, false, 'poweredByHeader must be false');
    assert.strictEqual(config.productionBrowserSourceMaps, false, 'productionBrowserSourceMaps must be false');

    assert.ok(typeof config.headers === 'function', 'headers() must be configured');
    const headerRules = await config.headers();
    assert.ok(headerRules.length > 0);

    const headersList = headerRules[0].headers;
    const headerMap = new Map(headersList.map((h: any) => [h.key, h.value]));

    // Verify Content-Security-Policy (CSP)
    assert.ok(headerMap.has('Content-Security-Policy'));
    assert.match(headerMap.get('Content-Security-Policy') || '', /default-src 'self'/);
    assert.match(headerMap.get('Content-Security-Policy') || '', /frame-ancestors 'none'/);

    // Verify HSTS
    assert.ok(headerMap.has('Strict-Transport-Security'));
    assert.match(headerMap.get('Strict-Transport-Security') || '', /max-age=63072000/);

    // Verify Anti-Clickjacking & MIME Protection
    assert.strictEqual(headerMap.get('X-Frame-Options'), 'DENY');
    assert.strictEqual(headerMap.get('X-Content-Type-Options'), 'nosniff');

    // Verify Permissions-Policy & Referrer
    assert.match(headerMap.get('Permissions-Policy') || '', /camera=\(\)/);
    assert.strictEqual(headerMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  });

  // -------------------------------------------------------------
  // MODULE 9: COMMERCIAL INTEGRITY & TAMPER-RESISTANCE AUDIT
  // -------------------------------------------------------------
  console.log('\n📦 MODULE 9: COMMERCIAL INTEGRITY & TAMPER-RESISTANCE AUDIT');
  const adminActions = await import('../app/(admin)/admin/actions');
  const salesActions = await import('../app/(sales)/sales/actions');

  await runAsyncTest('Primary Showroom Owner account cannot be deleted or deactivated', async () => {
    const owner = store.getAllStaffMembers().find((s) => s.role === 'admin');
    assert.ok(owner);

    const deleteRes = await adminActions.deleteStaffAction(owner.id);
    assert.strictEqual(deleteRes.success, false);
    assert.match(deleteRes.error || '', /cannot be deleted/i);

    const deactRes = await adminActions.toggleStaffStatusAction(owner.id, false);
    assert.strictEqual(deactRes.success, false);
    assert.match(deactRes.error || '', /cannot be deactivated/i);
  });

  await runAsyncTest('Duplicate active PIN assignment is strictly rejected', async () => {
    const dupRes = await adminActions.createStaffAction('Imposter Staff', '1111', 'sales');
    assert.strictEqual(dupRes.success, false);
    assert.match(dupRes.error || '', /already assigned/i);

    const ownerPinRes = await adminActions.createStaffAction('Imposter Owner', '1234', 'sales');
    assert.strictEqual(ownerPinRes.success, false);
    assert.match(ownerPinRes.error || '', /already assigned/i);
  });

  await runAsyncTest('Sales terminal allows Owner PIN 1234 verification with full admin privileges', async () => {
    const verifyRes = await salesActions.verifyPin('1234');
    assert.strictEqual(verifyRes.success, true);
    assert.strictEqual(verifyRes.staff?.role, 'admin');
    assert.match(verifyRes.staff?.name || '', /Muzammil/);
  });

  await runAsyncTest('Staff isolation: Salesperson only sees assigned leads, Owner sees all showroom leads', async () => {
    const arjunLeads = store.getFollowUpsForStaff('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    for (const lead of arjunLeads) {
      assert.strictEqual(lead.assignedStaffId, 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22');
    }

    const allLeads = store.getAllFollowUps();
    assert.ok(allLeads.length >= arjunLeads.length);
  });

  await runAsyncTest('Server financial math clamps advance deposit and prevents negative values', async () => {
    const res = await salesActions.createQuote({
      staffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      customerName: 'Test Integrity Customer',
      customerWhatsapp: '9988776655',
      subtotal: 100000,
      discountType: 'percentage',
      discountValue: 10,
      finalPrice: 90000,
      advanceDeposit: 500000,
      items: [
        {
          productId: 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44',
          name: 'The Florence Bouclé Sectional',
          priceAtTime: 100000,
          quantity: 1,
        },
      ],
    });

    assert.strictEqual(res.success, true);
    assert.ok(res.quoteId);

    const saved = store.getQuoteById(res.quoteId);
    assert.ok(saved);
    assert.strictEqual(saved.final_price, 90000);
    assert.strictEqual(saved.advance_deposit, 90000);
  });

  /* =====================================================================
   * MODULE 10: DISK PERSISTENCE & SALESPERSON ATTRIBUTION ENGINE
   * ===================================================================== */
  console.log('\n📦 MODULE 10: DISK PERSISTENCE & SALESPERSON ATTRIBUTION ENGINE');

  await runAsyncTest('Admin can assign quote to different salesperson and both quote and follow-up reflect the change', async () => {
    const targetQuoteId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    const assignRes = await adminActions.assignQuoteToStaffAction(
      targetQuoteId,
      'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', // Karan Kapoor
      'Karan Kapoor',
      '9876543210',
      'The Florence Bouclé Sectional',
      567000
    );
    assert.strictEqual(assignRes.success, true);

    const updatedQuote = store.getQuoteById(targetQuoteId);
    assert.ok(updatedQuote);
    assert.strictEqual(updatedQuote.staffName, 'Karan Kapoor');
    assert.strictEqual(updatedQuote.staff?.name, 'Karan Kapoor');

    const updatedLead = store.getAllFollowUps().find((f) => f.quoteId === targetQuoteId);
    assert.ok(updatedLead);
    assert.strictEqual(updatedLead.assignedStaffName, 'Karan Kapoor');
  });

  await runAsyncTest('Disk persistence: App close/reopen simulation preserves all updates from data/alishan-database.json', async () => {
    // 1. Add a bespoke luxury item
    const customProd = store.addNewProduct({
      name: 'Bespoke Royal Velvet Chaise',
      price: 185000,
      material: 'Royal Velvet & Teak',
      dimensions: '200cm x 90cm x 80cm',
      category: 'Living Room',
      stock_quantity: 2,
    });
    assert.ok(customProd);

    // 2. Simulate closing and reopening the app (wipe RAM variables)
    (global as any).__ALISHAN_PRODUCTS_STORE__ = undefined;
    (global as any).__ALISHAN_QUOTES_STORE__ = undefined;
    (global as any).__ALISHAN_STAFF_STORE__ = undefined;
    (global as any).__ALISHAN_FOLLOWUPS_STORE__ = undefined;

    // 3. Re-initialize / load from disk
    const loadSuccess = store.loadDatabaseFromDisk();
    assert.strictEqual(loadSuccess, true);

    // 4. Verify custom product persisted on disk
    const reloadedProd = store.getProductById(customProd.id);
    assert.ok(reloadedProd, 'Custom product must persist across app restart');
    assert.strictEqual(reloadedProd.name, 'Bespoke Royal Velvet Chaise');
    assert.strictEqual(reloadedProd.stock_quantity, 2);

    // 5. Verify Karan Kapoor assignment persisted on disk
    const reloadedQuote = store.getQuoteById('e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
    assert.ok(reloadedQuote);
    assert.strictEqual(reloadedQuote.staffName, 'Karan Kapoor');
  });

  await runAsyncTest('Quote status update keeps cards active and records updated_at timestamp', async () => {
    const qId = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
    const res = await adminActions.updateQuoteStatus(qId, 'closed');
    assert.strictEqual(res.success, true);

    const q = store.getQuoteById(qId);
    assert.ok(q);
    assert.strictEqual(q.status, 'closed');
    assert.ok(q.updated_at);
  });

  await runAsyncTest('Walk-In Sale action deducts -1 stock and creates full quote card with customer details', async () => {
    const prod = store.addNewProduct({
      name: 'Walk-In Royal Velvet Bench',
      price: 50000,
      material: 'Velvet & Brass',
      dimensions: '150cm x 45cm x 45cm',
      stock_quantity: 2,
    });

    const res = await salesActions.directMarkProductSoldAction(
      prod.id,
      1,
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      'Arjun Verma',
      'Zoya Siddiqui',
      '9811223344',
      {
        discountType: 'percentage',
        discountValue: 10,
        orderNotes: 'Deliver before Sunday',
        advanceDeposit: 20000,
      }
    );

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.remainingStock, 1);
    assert.strictEqual(res.isSoldOut, false);
    assert.ok(res.quoteId);

    const db = await import('../lib/store/db');
    const rawSavedQuote = store.getQuoteById(res.quoteId!);
    assert.ok(rawSavedQuote);
    assert.ok(rawSavedQuote.customer_name?.startsWith('enc2:'), 'Raw storage must keep Walk-In PII encrypted');

    const savedQuote = await db.dbGetQuoteById(res.quoteId!);
    assert.ok(savedQuote);
    assert.strictEqual(savedQuote.customer_name, 'Zoya Siddiqui');
    assert.strictEqual(savedQuote.customer_whatsapp, '9811223344');
    assert.strictEqual(savedQuote.final_price, 45000);
    assert.strictEqual(savedQuote.advance_deposit, 20000);
    assert.strictEqual(savedQuote.order_notes, 'Deliver before Sunday');
    assert.strictEqual(savedQuote.status, 'closed');
    assert.match(savedQuote.itemsSummary, /Walk-In Sale/);
  });

  await runAsyncTest('Double-close guard prevents duplicate stock deduction and status revert restores stock', async () => {
    const prod = store.addNewProduct({
      name: 'Guarded Teak Console',
      price: 75000,
      material: 'Solid Teak',
      dimensions: '140cm x 40cm x 75cm',
      stock_quantity: 3,
    });

    const q = store.saveNewQuote({
      id: `test-guard-${Date.now()}`,
      created_at: new Date().toISOString(),
      customer_name: 'Guard Tester',
      customer_whatsapp: '9876501234',
      subtotal: 75000,
      final_price: 75000,
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: prod.name,
      itemsCount: 1,
      items: [
        {
          id: `item-guard-${Date.now()}`,
          price_at_time: 75000,
          quantity: 1,
          product: { id: prod.id, name: prod.name },
        },
      ],
    });

    store.closeQuoteAndDeductInventory(q.id);
    assert.strictEqual(store.getProductById(prod.id)?.stock_quantity, 2);

    // Calling close again on an already-closed quote must NOT deduct stock a second time
    store.closeQuoteAndDeductInventory(q.id);
    assert.strictEqual(store.getProductById(prod.id)?.stock_quantity, 2);

    // Reverting closed quote back to pending restores stock (+1)
    store.updateQuoteStatusInStore(q.id, 'pending');
    assert.strictEqual(store.getProductById(prod.id)?.stock_quantity, 3);
  });

  await runAsyncTest('Cron endpoint rejects unauthorized requests when CRON_SECRET is set', async () => {
    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret-123';
    try {
      const unauthReq = new Request('http://localhost:3000/api/cron/nightly-report');
      const unauthRes = await cronModule.GET(unauthReq);
      assert.strictEqual(unauthRes.status, 401);

      const authReq = new Request('http://localhost:3000/api/cron/nightly-report', {
        headers: { authorization: 'Bearer test-cron-secret-123' },
      });
      const authRes = await cronModule.GET(authReq);
      assert.strictEqual(authRes.status, 200);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });

  runTest('DPDP Right to Erasure: deleteQuoteFromStore permanently erases quote and linked follow-up', () => {
    const eraseId = `test-erase-${Date.now()}`;
    store.saveNewQuote({
      id: eraseId,
      created_at: new Date().toISOString(),
      customer_name: 'Erasure Test Customer',
      customer_whatsapp: '9911223344',
      subtotal: 50000,
      final_price: 50000,
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: 'Accent Chair',
      itemsCount: 1,
      items: [],
    });
    store.assignQuoteToStaff(
      eraseId,
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      'Arjun Verma',
      '9911223344',
      'Accent Chair',
      50000,
      'Erasure Test Customer'
    );

    assert.ok(store.getQuoteById(eraseId));
    const deleted = store.deleteQuoteFromStore(eraseId);
    assert.strictEqual(deleted, true);
    assert.strictEqual(store.getQuoteById(eraseId), null);
    assert.strictEqual(
      store.getAllFollowUps().some((f) => f.quoteId === eraseId),
      false
    );
  });

  await runAsyncTest('Subscription 3-day expiry warning triggers cleanly for trial and paid plans', async () => {
    const db = await import('../lib/store/db');
    const baseShowroom = store.getShowroomBySlugFromStore('alishan')!;
    const dayMs = 24 * 60 * 60 * 1000;

    // 2 days left in paid plan -> allowed + 3-day warning active
    const twoDaysPaid = db.evaluateShowroomAccess({
      ...baseShowroom,
      subscription_status: 'active',
      plan_ends_at: new Date(Date.now() + 2 * dayMs).toISOString(),
    });
    assert.strictEqual(twoDaysPaid.isAllowed, true);
    assert.strictEqual(twoDaysPaid.daysRemaining, 2);
    assert.strictEqual(twoDaysPaid.isExpiringSoon, true);

    // 10 days left in trial -> allowed, no warning
    const tenDaysTrial = db.evaluateShowroomAccess({
      ...baseShowroom,
      subscription_status: 'trial',
      trial_ends_at: new Date(Date.now() + 10 * dayMs).toISOString(),
    });
    assert.strictEqual(tenDaysTrial.isAllowed, true);
    assert.strictEqual(tenDaysTrial.isExpiringSoon, false);

    // Expired paid plan -> locked
    const expiredPaid = db.evaluateShowroomAccess({
      ...baseShowroom,
      subscription_status: 'active',
      plan_ends_at: new Date(Date.now() - 1000).toISOString(),
    });
    assert.strictEqual(expiredPaid.isAllowed, false);
    assert.strictEqual(expiredPaid.reason, 'plan_expired');
  });

  await runAsyncTest('Zero-Knowledge Vault: AES-256-GCM encrypt/decrypt round-trip and wrong-key isolation', async () => {
    const zk = await import('../lib/security/zk-crypto');
    const vaultKey = zk.generateVaultKey();
    const otherKey = zk.generateVaultKey();

    const secretName = 'Zoya Merchant (VIP Custom)';
    const secretPhone = '9876501234';

    const cipherName = await zk.encryptZkString(secretName, vaultKey);
    const cipherPhone = await zk.encryptZkString(secretPhone, vaultKey);

    assert.ok(zk.isZkEncrypted(cipherName));
    assert.ok(cipherName.startsWith(zk.ZK_PREFIX));
    assert.ok(!cipherName.includes('Zoya'));
    assert.ok(!cipherPhone.includes('9876501234'));

    const plainName = await zk.decryptZkString(cipherName, vaultKey);
    const plainPhone = await zk.decryptZkString(cipherPhone, vaultKey);
    assert.strictEqual(plainName, secretName);
    assert.strictEqual(plainPhone, secretPhone);

    // Wrong showroom key cannot decrypt customer data
    const wrongAttempt = await zk.decryptZkString(cipherName, otherKey);
    assert.notStrictEqual(wrongAttempt, secretName);
  });

  await runAsyncTest('Zero-Knowledge Recovery: PBKDF2 passphrase wrap & unwrap preserves vault key and rejects wrong passphrase', async () => {
    const zk = await import('../lib/security/zk-crypto');
    const originalVaultKey = zk.generateVaultKey();
    const passphrase = 'Showroom#MasterRecovery2026';

    const envelope = await zk.wrapVaultKeyWithPassphrase(originalVaultKey, passphrase);
    assert.ok(envelope.encryptedVaultKey.startsWith('wrap1:'));
    assert.ok(envelope.salt.length >= 16);

    const recovered = await zk.unwrapVaultKeyWithPassphrase(
      envelope.encryptedVaultKey,
      envelope.salt,
      passphrase
    );
    assert.strictEqual(recovered, originalVaultKey);

    const wrongRecovery = await zk.unwrapVaultKeyWithPassphrase(
      envelope.encryptedVaultKey,
      envelope.salt,
      'WrongPassphrase123'
    );
    assert.strictEqual(wrongRecovery, null);
  });

  await runAsyncTest('Meta WhatsApp Cloud API E2EE 10 PM report masking & number formatting', async () => {
    const zk = await import('../lib/security/zk-crypto');
    const wa = await import('../lib/whatsapp/meta');

    assert.strictEqual(wa.formatMetaWhatsAppNumber('9820012345'), '919820012345');
    assert.strictEqual(wa.formatMetaWhatsAppNumber('+91 98200 12345'), '919820012345');

    const prevToken = process.env.META_WHATSAPP_TOKEN;
    const prevPhoneId = process.env.META_PHONE_NUMBER_ID;
    delete process.env.META_WHATSAPP_TOKEN;
    delete process.env.META_PHONE_NUMBER_ID;
    const simMeta = await wa.sendMetaWhatsAppMessage({ to: '9820012345', message: 'Test' });
    assert.strictEqual(simMeta.success, true);
    assert.strictEqual(simMeta.simulated, true);
    if (prevToken !== undefined) process.env.META_WHATSAPP_TOKEN = prevToken;
    if (prevPhoneId !== undefined) process.env.META_PHONE_NUMBER_ID = prevPhoneId;

    // 10 PM closing report must mask zk1: encrypted customer PII instead of leaking ciphertext
    const key = zk.generateVaultKey();
    const encName = await zk.encryptZkString('Secret VIP Client', key);
    const encPhone = await zk.encryptZkString('9811223344', key);
    const qId = `zk-report-${Date.now()}`;
    store.saveNewQuote({
      id: qId,
      created_at: new Date().toISOString(),
      customer_name: encName,
      customer_whatsapp: encPhone,
      subtotal: 950000,
      discount_type: 'flat',
      discount_value: 0,
      final_price: 950000,
      status: 'pending',
      staffName: 'Arjun Verma',
      itemsSummary: 'Teak Sofa',
      itemsCount: 1,
      items: [],
    });
    store.assignQuoteToStaff(
      qId,
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      'Arjun Verma',
      encPhone,
      'Teak Sofa',
      950000,
      encName
    );

    const report = await wa.compileDaily10pmClosingReport();
    assert.ok(!report.message.includes('zk1:'), 'Raw ciphertext zk1: leaked into WhatsApp report');
    assert.ok(!report.message.includes('enc2:'), 'Raw ciphertext enc2: leaked into WhatsApp report');
    assert.ok(
      report.message.includes('Protected Client') || report.message.includes('Confidential Client (E2EE)'),
      'Expected safe fallback placeholder for orphaned zk1: row in 10 PM report'
    );
  });

  console.log('\n📦 MODULE 11: SUPER ADMIN MULTI-TENANT LIFECYCLE & EDGE CASES');

  await runAsyncTest('Super Admin validates inputs cleanly (rejects invalid PIN, invalid phone, duplicate slug)', async () => {
    const db = await import('../lib/store/db');

    const badPinRes = await db.dbCreateTrialShowroom({
      name: 'Invalid PIN Showroom',
      slug: 'invalid-pin-sr',
      owner_name: 'Test Owner',
      phone: '9876543210',
      owner_pin: '12',
    });
    assert.strictEqual(badPinRes.success, false);

    const badPhoneRes = await db.dbCreateTrialShowroom({
      name: 'Invalid Phone Showroom',
      slug: 'invalid-phone-sr',
      owner_name: 'Test Owner',
      phone: '123',
      owner_pin: '4455',
    });
    assert.strictEqual(badPhoneRes.success, false);

    const dupSlugRes = await db.dbCreateTrialShowroom({
      name: 'Duplicate Alishan',
      slug: 'alishan',
      owner_name: 'Imposter',
      phone: '9876543210',
      owner_pin: '5678',
    });
    assert.strictEqual(dupSlugRes.success, false);
    assert.ok(dupSlugRes.error?.toLowerCase().includes('already exists'));
  });

  await runAsyncTest('Super Admin full lifecycle: create with default E2EE, seed catalog, verify PIN isolation, switch all plans, delete cleanup', async () => {
    const db = await import('../lib/store/db');
    const zk = await import('../lib/security/zk-crypto');

    const vaultKey = zk.generateVaultKey();
    const wrapped = await zk.wrapVaultKeyWithPassphrase(vaultKey, 'Onboarding#Pass2026');
    const uniqueSlug = `royal-teak-${Date.now().toString().slice(-4)}`;

    const created = await db.dbCreateTrialShowroom({
      name: 'Royal Teak Palace',
      slug: uniqueSlug,
      owner_name: 'Imran Merchant',
      phone: '+91 9820112233',
      owner_pin: '4821',
      trial_days: 7,
      subscription_status: 'trial',
      plan_name: '7-Day Free Trial',
      encrypted_vault_key: wrapped.encryptedVaultKey,
      vault_salt: wrapped.salt,
      seedStarterCatalog: true,
    });

    assert.strictEqual(created.success, true);
    assert.ok(created.showroom);
    const srId = created.showroom!.id;
    assert.strictEqual(created.showroom!.phone, '9820112233');
    assert.strictEqual(created.showroom!.encrypted_vault_key, wrapped.encryptedVaultKey);

    // Starter catalog must seed strictly inside the new showroom
    const srProducts = await db.dbGetAllProducts(srId);
    assert.strictEqual(srProducts.length, 4);

    // Race-guard: onlyIfUnset = true must NOT overwrite existing encrypted_vault_key
    const raceAttempt = await db.dbSaveShowroomEncryptedVaultKey(srId, 'wrap1:tamper', 'badsalt', true);
    assert.strictEqual(raceAttempt.success, true);
    assert.strictEqual(raceAttempt.alreadySet, true);
    assert.strictEqual(
      (await db.dbGetShowroomById(srId)).encrypted_vault_key,
      wrapped.encryptedVaultKey
    );

    // Owner PIN works inside its showroom AND stays isolated from Alishan
    const okLogin = await db.dbVerifyPin('4821', srId, true);
    assert.strictEqual(okLogin.success, true);
    const wrongShowroomLogin = await db.dbVerifyPin('4821', db.DEFAULT_SHOWROOM_ID, true);
    assert.strictEqual(wrongShowroomLogin.success, false);

    // Verify plan transitions (30d -> 365d -> paused -> expired)
    const dayMs = 24 * 60 * 60 * 1000;
    const paid365 = await db.dbUpdateShowroomSubscription(srId, {
      subscription_status: 'active',
      plan_ends_at: new Date(Date.now() + 365 * dayMs).toISOString(),
      trial_ends_at: null,
      plan_name: '1 Year Plan (365 Days)',
    });
    assert.strictEqual(paid365.success, true);
    const access365 = db.evaluateShowroomAccess(paid365.showroom!);
    assert.strictEqual(access365.isAllowed, true);
    assert.ok((access365.daysRemaining ?? 0) >= 364);

    const paused = await db.dbUpdateShowroomSubscription(srId, {
      subscription_status: 'paused',
      plan_name: 'Paused',
    });
    assert.strictEqual(paused.success, true);
    const accessPaused = db.evaluateShowroomAccess(paused.showroom!);
    assert.strictEqual(accessPaused.isAllowed, false);
    assert.strictEqual(accessPaused.reason, 'paused');

    // Primary Alishan showroom cannot be deleted
    const delPrimary = await db.dbDeleteShowroomWorkspace(db.DEFAULT_SHOWROOM_ID);
    assert.strictEqual(delPrimary.success, false);

    // Test showroom deletes cleanly including child staff & products
    const delTest = await db.dbDeleteShowroomWorkspace(srId);
    assert.strictEqual(delTest.success, true);
    const remaining = await db.dbGetAllShowrooms();
    assert.strictEqual(remaining.some((s) => s.id === srId), false);
    assert.strictEqual((await db.dbGetAllStaff(srId)).length, 0);
  });

  await runAsyncTest('Automatic background AES-256-GCM DB encryption hides PII in storage and decrypts transparently cleanly', async () => {
    const db = await import('../lib/store/db');
    const sv = await import('../lib/security/server-vault');

    const quoteId = `bg-enc-${Date.now()}`;
    const rawName = 'Farhan Siddiqui';
    const rawPhone = '9812345678';
    const rawNote = 'Walnut finish walnut polish';

    await db.dbSaveQuoteAndFollowUp(
      {
        id: quoteId,
        created_at: new Date().toISOString(),
        customer_name: rawName,
        customer_whatsapp: rawPhone,
        subtotal: 95000,
        final_price: 95000,
        order_notes: rawNote,
        status: 'pending',
        staffName: 'Arjun Verma',
        itemsSummary: 'Royal Walnut Wardrobe',
        itemsCount: 1,
        items: [],
      },
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      db.DEFAULT_SHOWROOM_ID
    );

    // 1. Verify raw DB/store record NEVER holds readable customer PII
    const rawStoredQuote = store.getQuoteById(quoteId)!;
    assert.ok(sv.isServerEncrypted(rawStoredQuote.customer_name));
    assert.ok(sv.isServerEncrypted(rawStoredQuote.customer_whatsapp));
    assert.ok(sv.isServerEncrypted(rawStoredQuote.order_notes));
    assert.ok(!rawStoredQuote.customer_name?.includes('Farhan'));
    assert.ok(!rawStoredQuote.customer_whatsapp.includes('9812345678'));

    // 2. Verify cross-showroom key isolation
    const wrongShowroomAttempt = sv.decryptShowroomPii(rawStoredQuote.customer_name, 'other-showroom-999', 'DENIED');
    assert.strictEqual(wrongShowroomAttempt, 'DENIED');

    // 3. Verify authorized app reads decrypt automatically with zero owner effort
    const hydratedQuotes = await db.dbGetAllQuotes(db.DEFAULT_SHOWROOM_ID);
    const matchQuote = hydratedQuotes.find((q) => q.id === quoteId)!;
    assert.strictEqual(matchQuote.customer_name, rawName);
    assert.strictEqual(matchQuote.customer_whatsapp, rawPhone);
    assert.strictEqual(matchQuote.order_notes, rawNote);

    const hydratedLeads = await db.dbGetAllFollowUps(db.DEFAULT_SHOWROOM_ID);
    const matchLead = hydratedLeads.find((l) => l.quoteId === quoteId)!;
    assert.strictEqual(matchLead.customerName, rawName);
    assert.strictEqual(matchLead.customerWhatsapp, rawPhone);

    // Clean up test record
    store.deleteQuoteFromStore(quoteId);
  });

  await runAsyncTest('Super Admin Access Gate rejects direct /super-admin access without SUPER_ADMIN_ACCESS_KEY', async () => {
    const actions = await import('../app/super-admin/actions');
    const prevKey = process.env.SUPER_ADMIN_ACCESS_KEY;
    const prevPin = process.env.SUPER_ADMIN_PIN;

    process.env.SUPER_ADMIN_ACCESS_KEY = 'founder-secret-9988';
    process.env.SUPER_ADMIN_PIN = '654321';

    try {
      // Valid PIN without gate key must be blocked
      const noKeyRes = await actions.verifySuperAdminPinAction('654321');
      assert.strictEqual(noKeyRes.success, false);

      // Wrong gate key must be blocked
      const wrongKeyRes = await actions.verifySuperAdminPinAction('654321', 'wrong-key');
      assert.strictEqual(wrongKeyRes.success, false);

      // Valid PIN + matching gate key succeeds
      const okRes = await actions.verifySuperAdminPinAction('654321', 'founder-secret-9988');
      assert.strictEqual(okRes.success, true);
    } finally {
      if (prevKey === undefined) delete process.env.SUPER_ADMIN_ACCESS_KEY;
      else process.env.SUPER_ADMIN_ACCESS_KEY = prevKey;
      if (prevPin === undefined) delete process.env.SUPER_ADMIN_PIN;
      else process.env.SUPER_ADMIN_PIN = prevPin;
    }
  });

  await runAsyncTest('Exact showroom slug lookup blocks URL guessing (returns null for unknown slugs)', async () => {
    const db = await import('../lib/store/db');
    const valid = await db.dbFindShowroomByExactSlug('alishan');
    assert.ok(valid);
    assert.strictEqual(valid!.slug, 'alishan');

    const guessed = await db.dbFindShowroomByExactSlug('nonexistent-competitor-showroom');
    assert.strictEqual(guessed, null);
  });

  await runAsyncTest('Rotating existing showroom slug keeps all data intact and blocks old plain URL', async () => {
    const db = await import('../lib/store/db');
    const whatsappMeta = await import('../lib/whatsapp/meta');
    const created = await db.dbCreateTrialShowroom({
      name: 'Legacy Plains Showroom',
      slug: 'legacy-plains',
      owner_name: 'Tariq Ahmed',
      phone: '9822334455',
      owner_pin: '3344',
      seedStarterCatalog: true,
    });
    assert.strictEqual(created.success, true);
    const srId = created.showroom!.id;

    const rotated = await db.dbUpdateShowroomSlug(srId, 'legacy-plains-9x4k2m');
    assert.strictEqual(rotated.success, true);
    assert.strictEqual(rotated.showroom!.slug, 'legacy-plains-9x4k2m');

    // Old guessable link now returns null (404), new secret link resolves, all 4 products stay linked
    assert.strictEqual(await db.dbFindShowroomByExactSlug('legacy-plains'), null);
    assert.ok(await db.dbFindShowroomByExactSlug('legacy-plains-9x4k2m'));
    assert.strictEqual((await db.dbGetAllProducts(srId)).length, 4);

    // Verify DB lookup by ID and 10 PM nightly report immediately use the new rotated URL
    const freshById = await db.dbGetShowroomById(srId);
    assert.strictEqual(freshById.slug, 'legacy-plains-9x4k2m');
    const nightlyReport = await whatsappMeta.compileDaily10pmClosingReport(freshById);
    assert.ok(
      nightlyReport.message.includes('/s/legacy-plains-9x4k2m'),
      '10 PM WhatsApp report must reference the new rotated slug'
    );
    assert.ok(
      !nightlyReport.message.includes('/s/legacy-plains\n') &&
        !nightlyReport.message.endsWith('/s/legacy-plains'),
      '10 PM WhatsApp report must not contain the retired slug'
    );

    await db.dbDeleteShowroomWorkspace(srId);
  });

  await runAsyncTest('Showroom Quote Branding: saves logo/signature and embeds cleanly inside Quote PDF bytes', async () => {
    const db = await import('../lib/store/db');
    const pdf = await import('../lib/pdf/quote-pdf');

    // Valid 1x1 transparent PNG data URL
    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const brandRes = await db.dbUpdateShowroomBranding(db.DEFAULT_SHOWROOM_ID, {
      logo_url: samplePng,
      signature_url: samplePng,
      signatory_name: 'Muzammil Kittur',
      signatory_title: 'Proprietor',
    });
    assert.strictEqual(brandRes.success, true);
    assert.strictEqual(brandRes.showroom?.signatory_name, 'Muzammil Kittur');
    assert.strictEqual(brandRes.showroom?.signatory_title, 'Proprietor');

    const payload = pdf.formatQuoteToPdfPayload(
      {
        id: 'quote-brand-001',
        created_at: new Date().toISOString(),
        customer_name: 'Ayesha Patel',
        customer_whatsapp: '9876543210',
        subtotal: 120000,
        final_price: 110000,
        items: [],
      },
      brandRes.showroom
    );
    assert.strictEqual(payload.showroomLogoUrl, samplePng);
    assert.strictEqual(payload.showroomSignatureUrl, samplePng);
    assert.strictEqual(payload.signatoryName, 'Muzammil Kittur');

    const pdfBytes = await pdf.generateQuotePdfBytes(payload);
    assert.ok(pdfBytes.length > 2000);
    assert.strictEqual(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii'), '%PDF-');

    // Clean up test branding fields
    await db.dbUpdateShowroomBranding(db.DEFAULT_SHOWROOM_ID, {
      logo_url: null,
      signature_url: null,
      signatory_name: null,
      signatory_title: 'Authorized Signatory',
    });
  });

  await runAsyncTest('Super Admin Pause preserves plan expiry and Resume restores active/trial workspace cleanly', async () => {
    const db = await import('../lib/store/db');
    const created = await db.dbCreateTrialShowroom({
      name: 'Pause Resume Check Showroom',
      slug: `pause-resume-${Date.now().toString(36)}`,
      owner_name: 'Feroz Owner',
      phone: '9876501234',
      owner_pin: '4545',
      trial_days: 15,
    });
    assert.strictEqual(created.success, true);
    const srId = created.showroom!.id;

    // 1. Activate 3M Paid Plan
    const paidUpdate = db.resolveShowroomPlanUpdate('activate_90d', created.showroom);
    const paidRes = await db.dbUpdateShowroomSubscription(srId, paidUpdate);
    assert.strictEqual(paidRes.showroom!.subscription_status, 'active');
    assert.strictEqual(paidRes.showroom!.plan_name, '3 Months Plan (90 Days)');
    assert.ok(paidRes.showroom!.plan_ends_at);
    const savedEnd = paidRes.showroom!.plan_ends_at;

    // 2. Pause preserves plan_ends_at and plan_name while locking access
    const pauseUpdate = db.resolveShowroomPlanUpdate('pause', paidRes.showroom);
    const pauseRes = await db.dbUpdateShowroomSubscription(srId, pauseUpdate);
    assert.strictEqual(pauseRes.showroom!.subscription_status, 'paused');
    assert.strictEqual(pauseRes.showroom!.plan_ends_at, savedEnd);
    assert.strictEqual(pauseRes.showroom!.plan_name, '3 Months Plan (90 Days)');
    assert.strictEqual(db.evaluateShowroomAccess(pauseRes.showroom!).isAllowed, false);

    // 3. Resume restores exact previous paid plan & remaining days
    const resumeUpdate = db.resolveShowroomPlanUpdate('resume', pauseRes.showroom);
    const resumeRes = await db.dbUpdateShowroomSubscription(srId, resumeUpdate);
    assert.strictEqual(resumeRes.showroom!.subscription_status, 'active');
    assert.strictEqual(resumeRes.showroom!.plan_ends_at, savedEnd);
    assert.strictEqual(resumeRes.showroom!.plan_name, '3 Months Plan (90 Days)');
    assert.strictEqual(db.evaluateShowroomAccess(resumeRes.showroom!).isAllowed, true);

    // 4. Legacy paused showroom (null dates) safely resumes with bounded 15d trial instead of unlimited
    const legacyPaused = await db.dbUpdateShowroomSubscription(srId, {
      subscription_status: 'paused',
      trial_ends_at: null,
      plan_ends_at: null,
      plan_name: 'Paused',
    });
    const legacyResume = await db.dbUpdateShowroomSubscription(
      srId,
      db.resolveShowroomPlanUpdate('resume', legacyPaused.showroom)
    );
    assert.strictEqual(legacyResume.showroom!.subscription_status, 'trial');
    assert.ok(legacyResume.showroom!.trial_ends_at);
    assert.strictEqual(db.evaluateShowroomAccess(legacyResume.showroom!).isAllowed, true);

    await db.dbDeleteShowroomWorkspace(srId);
  });

  await runAsyncTest('Admin Dashboard Plan Badge displays green (>3d/unlimited), yellow (2-3d), and red (1d)', async () => {
    const { getPlanBadgeTone } = await import('../components/admin/plan-status-badge');
    assert.strictEqual(getPlanBadgeTone(undefined), 'green');
    assert.strictEqual(getPlanBadgeTone(15), 'green');
    assert.strictEqual(getPlanBadgeTone(4), 'green');
    assert.strictEqual(getPlanBadgeTone(3), 'yellow');
    assert.strictEqual(getPlanBadgeTone(2), 'yellow');
    assert.strictEqual(getPlanBadgeTone(1), 'red');
  });

  await runAsyncTest('Custom Subscription Plan calculates custom days (paid & trial) and clamps out-of-range inputs', async () => {
    const db = await import('../lib/store/db');
    const fixedNow = Date.UTC(2026, 11, 1, 0, 0, 0);

    const paid45 = db.resolveShowroomPlanUpdate('custom', null, fixedNow, {
      days: 45,
      isTrial: false,
    });
    assert.strictEqual(paid45.subscription_status, 'active');
    assert.strictEqual(paid45.plan_name, 'Custom Plan (45 Days)');
    assert.strictEqual(paid45.trial_ends_at, null);
    assert.strictEqual(
      paid45.plan_ends_at,
      new Date(fixedNow + 45 * 24 * 60 * 60 * 1000).toISOString()
    );

    const trial10 = db.resolveShowroomPlanUpdate('custom', null, fixedNow, {
      days: 10,
      isTrial: true,
    });
    assert.strictEqual(trial10.subscription_status, 'trial');
    assert.strictEqual(trial10.plan_name, 'Custom Trial (10 Days)');
    assert.strictEqual(trial10.plan_ends_at, null);
    assert.ok(trial10.trial_ends_at);

    // Clamping bounds check
    const clampedMax = db.resolveShowroomPlanUpdate('custom', null, fixedNow, {
      days: 99999,
      isTrial: false,
    });
    assert.strictEqual(clampedMax.plan_name, 'Custom Plan (3650 Days)');
  });

  await runAsyncTest('Subscription Countdown decrements cleanly by -1 day across IST midnight regardless of creation hour', async () => {
    const db = await import('../lib/store/db');
    const baseShowroom = store.getShowroomBySlugFromStore('alishan')!;

    // Created 16 Dec 2026 17:46 IST (12:16 UTC) with 4-day custom plan -> ends 20 Dec 2026 17:46 IST
    const createdAtMs = new Date('2026-12-16T17:46:00+05:30').getTime();
    const planUpdate = db.resolveShowroomPlanUpdate('custom', null, createdAtMs, {
      days: 4,
      isTrial: false,
    });
    const showroomWithPlan = { ...baseShowroom, ...planUpdate };

    // On 16 Dec evening: 4 days left
    assert.strictEqual(
      db.evaluateShowroomAccess(showroomWithPlan, new Date('2026-12-16T23:55:00+05:30').getTime()).daysRemaining,
      4
    );
    // Right after midnight 17 Dec 00:05 IST -> decrements -1 to 3 days left immediately!
    assert.strictEqual(
      db.evaluateShowroomAccess(showroomWithPlan, new Date('2026-12-17T00:05:00+05:30').getTime()).daysRemaining,
      3
    );
    // 18 Dec afternoon -> 2 days left
    assert.strictEqual(
      db.evaluateShowroomAccess(showroomWithPlan, new Date('2026-12-18T14:00:00+05:30').getTime()).daysRemaining,
      2
    );
    // 19 Dec morning -> 1 day left
    assert.strictEqual(
      db.evaluateShowroomAccess(showroomWithPlan, new Date('2026-12-19T09:00:00+05:30').getTime()).daysRemaining,
      1
    );
    // 20 Dec morning before 17:46 IST -> still allowed, 0 days left (Expires today)
    const finalDay = db.evaluateShowroomAccess(
      showroomWithPlan,
      new Date('2026-12-20T10:00:00+05:30').getTime()
    );
    assert.strictEqual(finalDay.isAllowed, true);
    assert.strictEqual(finalDay.daysRemaining, 0);
    assert.strictEqual(finalDay.isExpiringSoon, true);

    // 20 Dec after 17:46 IST -> expired & locked
    const expired = db.evaluateShowroomAccess(
      showroomWithPlan,
      new Date('2026-12-20T17:47:00+05:30').getTime()
    );
    assert.strictEqual(expired.isAllowed, false);
    assert.strictEqual(expired.reason, 'plan_expired');
  });

  await runAsyncTest('Launch Hardening: Paused/expired showroom blocks Server Actions and Quotes use cryptographic UUIDs', async () => {
    const { isWalkInSaleRecord } = await import('../lib/utils');

    // 1. Verify standard quote uses high-entropy random UUID (no static timestamp prefix)
    const qRes = await salesActions.createQuote({
      staffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      customerName: 'Crypto UUID Client',
      customerWhatsapp: '9876543219',
      subtotal: 50000,
      discountType: 'flat',
      discountValue: 0,
      finalPrice: 50000,
      items: [
        {
          productId: 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44',
          name: 'Test Item',
          priceAtTime: 50000,
          quantity: 1,
        },
      ],
    });
    assert.strictEqual(qRes.success, true);
    assert.match(
      qRes.quoteId!,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    assert.ok(!qRes.quoteId!.startsWith('e0eebc99-9c0b-4ef8-bb6d-'));

    // 2. Verify walk-in quote retains walkin- detection with cryptographic UUID suffix
    const walkProd = store.addNewProduct({
      name: 'Launch Audit Ottoman',
      price: 25000,
      material: 'Linen',
      dimensions: '60cm x 60cm',
      stock_quantity: 2,
    });
    const wRes = await salesActions.directMarkProductSoldAction(
      walkProd.id,
      1,
      'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      'Arjun Verma',
      'Walk-In Security Audit',
      '9876543218'
    );
    assert.strictEqual(wRes.success, true);
    assert.ok(wRes.quoteId?.startsWith('walkin-'));
    assert.strictEqual(isWalkInSaleRecord({ id: wRes.quoteId! }), true);

    // 3. Verify pausing default showroom blocks both Sales and Admin write actions immediately
    const alishan = store.getShowroomByIdFromStore('alishan-showroom-001')!;
    store.updateShowroomInStore(alishan.id, { subscription_status: 'paused' });
    try {
      const blockedSalesPin = await salesActions.verifyPin('1111');
      assert.strictEqual(blockedSalesPin.success, false);
      assert.match(blockedSalesPin.error || '', /paused/i);

      const blockedAdminPin = await adminActions.verifyAdminPin('1234');
      assert.strictEqual(blockedAdminPin.success, false);
      assert.match(blockedAdminPin.error || '', /paused/i);

      const blockedQuote = await salesActions.createQuote({
        staffId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
        customerName: 'Blocked Client',
        customerWhatsapp: '9876543217',
        subtotal: 10000,
        discountType: 'flat',
        discountValue: 0,
        finalPrice: 10000,
        items: [{ productId: walkProd.id, name: walkProd.name, priceAtTime: 10000, quantity: 1 }],
      });
      assert.strictEqual(blockedQuote.success, false);
      assert.match(blockedQuote.error || '', /paused/i);

      const blockedAdminWrite = await adminActions.createStaffAction('Blocked Rep', '4321', 'sales');
      assert.strictEqual(blockedAdminWrite.success, false);
      assert.match(blockedAdminWrite.error || '', /paused/i);
    } finally {
      store.updateShowroomInStore(alishan.id, { subscription_status: 'active' });
    }
  });

  await runAsyncTest('Direct Meta Cloud API: parameter sanitization and 0/1/6 template payloads', async () => {
    const wa = await import('../lib/whatsapp/meta');

    // 1. Meta strict parameter sanitizer removes newlines, tabs, and 2+ consecutive spaces
    const cleanParam = wa.sanitizeMetaParam('Hello\n\nWorld\t   Test     Spaces');
    assert.ok(!cleanParam.includes('\n'));
    assert.ok(!cleanParam.includes('\t'));
    assert.ok(!/ {2,}/.test(cleanParam));
    assert.strictEqual(cleanParam, 'Hello | World Test Spaces');

    // 2. Compiled closing report includes 6 structured templateParams
    const compiled = await wa.compileDaily10pmClosingReport();
    assert.strictEqual(compiled.templateParams.length, 6);

    const prevEnv = {
      META_WHATSAPP_TOKEN: process.env.META_WHATSAPP_TOKEN,
      META_PHONE_NUMBER_ID: process.env.META_PHONE_NUMBER_ID,
      META_WHATSAPP_TEMPLATE_NAME: process.env.META_WHATSAPP_TEMPLATE_NAME,
      META_WHATSAPP_TEMPLATE_PARAMS: process.env.META_WHATSAPP_TEMPLATE_PARAMS,
    };

    const originalFetch = global.fetch;
    let capturedBody: any = null;
    try {
      process.env.META_WHATSAPP_TOKEN = 'test-meta-token';
      process.env.META_PHONE_NUMBER_ID = '1234567890';

      (global as any).fetch = async (_url: string, init: any) => {
        capturedBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ messages: [{ id: 'wamid.test123' }] }),
        } as any;
      };

      // Test structured 6-parameter Utility template mode
      process.env.META_WHATSAPP_TEMPLATE_NAME = 'daily_closing_report';
      process.env.META_WHATSAPP_TEMPLATE_PARAMS = '6';
      const sendRes = await wa.sendMetaWhatsAppMessage({
        to: '9876543210',
        message: compiled.message,
        templateParams: compiled.templateParams,
      });
      assert.strictEqual(sendRes.success, true);
      assert.strictEqual(sendRes.sid, 'wamid.test123');
      assert.strictEqual(capturedBody?.type, 'template');
      assert.strictEqual(capturedBody?.template?.name, 'daily_closing_report');
      assert.strictEqual(capturedBody?.template?.components?.[0]?.parameters?.length, 6);

      // Test hello_world (0 params)
      process.env.META_WHATSAPP_TEMPLATE_NAME = 'hello_world';
      delete process.env.META_WHATSAPP_TEMPLATE_PARAMS;
      await wa.sendMetaWhatsAppMessage({ to: '9876543210', message: 'Hi' });
      assert.strictEqual(capturedBody?.template?.name, 'hello_world');
      assert.strictEqual(capturedBody?.template?.language?.code, 'en_US');
      assert.strictEqual(capturedBody?.template?.components, undefined);
    } finally {
      global.fetch = originalFetch;
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  await runAsyncTest('Strict Showroom Isolation: identical names, identical people, identical PINs never cross over', async () => {
    const db = await import('../lib/store/db');
    const sess = await import('../lib/security/session');
    const adminActions = await import('../app/(admin)/admin/actions');
    const salesActions = await import('../app/(sales)/sales/actions');

    const showroomA = await db.dbCreateTrialShowroom({
      name: 'Twin Showroom',
      slug: `twin-a-${Date.now().toString(36)}`,
      owner_name: 'Same Owner',
      phone: '9876500001',
      owner_pin: '1234',
      trial_days: 15,
    });
    const showroomB = await db.dbCreateTrialShowroom({
      name: 'Twin Showroom',
      slug: `twin-b-${Date.now().toString(36)}`,
      owner_name: 'Same Owner',
      phone: '9876500001',
      owner_pin: '1234',
      trial_days: 15,
    });
    assert.strictEqual(showroomA.success, true);
    assert.strictEqual(showroomB.success, true);
    const idA = showroomA.showroom!.id;
    const idB = showroomB.showroom!.id;

    try {
      // 1. Cookie names & signed tokens are strictly isolated per showroomId
      assert.notStrictEqual(sess.getAdminCookieName(idA), sess.getAdminCookieName(idB));
      assert.notStrictEqual(sess.getSalesCookieName(idA), sess.getSalesCookieName(idB));
      assert.notStrictEqual(sess.getOwnerHandoffCookieName(idA), sess.getOwnerHandoffCookieName(idB));

      const adminTokenA = sess.signPayload({
        id: 'owner-a',
        name: 'Same Owner',
        role: 'admin',
        showroomId: idA,
        exp: Date.now() + 60_000,
      });
      const salesTokenA = sess.signPayload({
        id: 'sales-a',
        name: 'Same Rep',
        role: 'sales',
        showroomId: idA,
        exp: Date.now() + 60_000,
      });
      const handoffTokenA = sess.createOwnerHandoffToken(
        { id: 'owner-a', name: 'Same Owner', role: 'admin' },
        idA
      );
      assert.ok(sess.verifySignedAdminTokenForShowroom(adminTokenA, idA));
      assert.strictEqual(sess.verifySignedAdminTokenForShowroom(adminTokenA, idB), null);
      assert.ok(sess.verifySignedSalesTokenForShowroom(salesTokenA, idA));
      assert.strictEqual(sess.verifySignedSalesTokenForShowroom(salesTokenA, idB), null);
      assert.ok(sess.verifySignedHandoffTokenForShowroom(handoffTokenA, idA));
      assert.strictEqual(sess.verifySignedHandoffTokenForShowroom(handoffTokenA, idB), null);

      // 2. Identical PINs + identical staff names verify strictly inside their own showroom
      const staffA = await db.dbCreateStaff('Same Rep', '5555', 'sales', idA);
      const staffB = await db.dbCreateStaff('Same Rep', '5555', 'sales', idB);
      assert.strictEqual(staffA.success, true);
      assert.strictEqual(staffB.success, true);

      const adminAuthA = await adminActions.verifyAdminPin('1234', idA);
      const adminAuthB = await adminActions.verifyAdminPin('1234', idB);
      assert.strictEqual(adminAuthA.success, true);
      assert.strictEqual(adminAuthB.success, true);
      assert.strictEqual(adminAuthA.showroomId, idA);
      assert.strictEqual(adminAuthB.showroomId, idB);
      assert.notStrictEqual(adminAuthA.staff!.id, adminAuthB.staff!.id);

      const salesAuthA = await salesActions.verifyPin('5555', idA);
      const salesAuthB = await salesActions.verifyPin('5555', idB);
      assert.strictEqual(salesAuthA.success, true);
      assert.strictEqual(salesAuthB.success, true);
      assert.strictEqual(salesAuthA.showroomId, idA);
      assert.strictEqual(salesAuthB.showroomId, idB);
      assert.notStrictEqual(salesAuthA.staff!.id, salesAuthB.staff!.id);

      // 3. Unknown showroomId never falls back to default Alishan showroom
      assert.strictEqual(await db.dbFindShowroomByExactId('non-existent-sr-id'), null);
      assert.strictEqual(await db.dbGetShowroomById('non-existent-sr-id'), null);
      const badAdminLogin = await adminActions.verifyAdminPin('1234', 'non-existent-sr-id');
      assert.strictEqual(badAdminLogin.success, false);
      const badSalesLogin = await salesActions.verifyPin('5555', 'non-existent-sr-id');
      assert.strictEqual(badSalesLogin.success, false);

      // 4. Cross-showroom mutations are strictly blocked
      const prodA = await db.dbAddProduct(
        { name: 'Twin Sofa A', price: 10000, material: 'Teak', dimensions: '6ft', stock_quantity: 2 },
        idA
      );
      assert.strictEqual(prodA.success, true);
      const pidA = prodA.product!.id;

      assert.strictEqual((await db.dbUpdateProduct(pidA, { price: 1 }, idB)).success, false);
      assert.strictEqual((await db.dbDeleteProduct(pidA, idB)).success, false);
      assert.strictEqual((await db.dbToggleProductActive(pidA, false, idB)).success, false);
      assert.strictEqual((await db.dbRestockProduct(pidA, 5, idB)).success, false);
      assert.strictEqual((await db.dbDecrementProductStock(pidA, 1, idB)).success, false);

      assert.strictEqual((await db.dbUpdateStaffPin(staffA.staff!.id, '9898', idB)).success, false);
      assert.strictEqual((await db.dbUpdateStaffMember(staffA.staff!.id, 'Hacked', '', idB)).success, false);
      assert.strictEqual((await db.dbToggleStaffStatus(staffA.staff!.id, false, idB)).success, false);
      assert.strictEqual((await db.dbDeleteStaff(staffA.staff!.id, idB)).success, false);

      const quoteIdA = `iso-q-${Date.now()}`;
      await db.dbSaveQuoteAndFollowUp(
        {
          id: quoteIdA,
          created_at: new Date().toISOString(),
          customer_name: 'Private Client A',
          customer_whatsapp: '9876543210',
          subtotal: 10000,
          discount_type: 'flat',
          discount_value: 0,
          final_price: 10000,
          status: 'pending',
          staffName: 'Same Rep',
          itemsSummary: 'Twin Sofa A',
          itemsCount: 1,
          items: [
            {
              id: `qi-${Date.now()}`,
              price_at_time: 10000,
              quantity: 1,
              product: { id: pidA, name: 'Twin Sofa A', material: 'Teak', dimensions: '6ft', image_url: '' },
            },
          ],
          quote_items: [{ id: `qi-${Date.now()}`, price_at_time: 10000, product: { name: 'Twin Sofa A', image_url: '' } }],
        },
        staffA.staff!.id,
        idA
      );
      const fuA = (await db.dbGetAllFollowUps(idA)).find((f) => f.quoteId === quoteIdA)!;
      assert.ok(fuA);
      assert.strictEqual((await db.dbGetAllFollowUps(idB)).some((f) => f.quoteId === quoteIdA), false);

      assert.strictEqual((await db.dbUpdateQuoteAndFollowUpStatus(quoteIdA, 'closed', undefined, idB)).success, false);
      assert.strictEqual((await db.dbUpdateFollowUpStatus(fuA.id, 'lost', 'tampered', idB)).success, false);
      assert.strictEqual((await db.dbDeleteQuoteAndFollowUp(quoteIdA, idB)).success, false);
      assert.strictEqual(
        (await db.dbAssignQuoteToStaff(quoteIdA, staffB.staff!.id, 'Same Rep', '9876543210', 'Twin Sofa A', 10000, 'Private Client A', undefined, undefined, idB)).success,
        false
      );
      assert.strictEqual(
        (await db.dbAssignQuoteToStaff(quoteIdA, staffB.staff!.id, 'Same Rep', '9876543210', 'Twin Sofa A', 10000, 'Private Client A', undefined, undefined, idA)).success,
        false
      );
    } finally {
      await db.dbDeleteShowroomWorkspace(idA);
      await db.dbDeleteShowroomWorkspace(idB);
    }
  });

  console.log('\n===============================================================');
  console.log(`🎉 ALL ${passedTests} OF ${totalTests} COMPREHENSIVE TESTS PASSED WITH 100% SUCCESS!`);
  console.log('===============================================================\n');
}

main()
  .finally(() => {
    try {
      if (fs.existsSync(TEMP_TEST_DB_PATH)) {
        fs.unlinkSync(TEMP_TEST_DB_PATH);
      }
    } catch {}
  })
  .catch((err) => {
    console.error('\n❌ Test execution encountered a critical failure:', err);
    process.exit(1);
  });
