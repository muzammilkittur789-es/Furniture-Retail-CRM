import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_PRODUCTS,
  DEFAULT_ALISHAN_SHOWROOM_ID,
  getRelativeShowroomDate,
} from '../lib/store/showroom-store';

function loadEnvLocal(): Record<string, string> {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local not found.');
  }
  const env: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      env[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
    }
  }
  return env;
}

async function seedDemoData() {
  const env = loadEnvLocal();
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!url || !serviceKey || serviceKey.includes('PASTE_YOUR')) {
    throw new Error('Valid NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local.');
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const showroomId = DEFAULT_ALISHAN_SHOWROOM_ID;

  const srRes = await supabase.from('showrooms').upsert({
    id: showroomId,
    slug: 'alishan',
    name: 'Alishan Furnitures',
    short_code: 'AF',
    tagline: 'Luxury Living • Dining • Bedroom Collections',
    address: 'Old Hubli Road, Karnataka',
    phone: '7676482481',
    whatsapp_number: '7676482481',
    owner_name: 'Muzammil (Owner)',
    subscription_status: 'active',
    plan_name: 'Flagship Showroom Demo',
  });
  if (srRes.error) throw new Error('showrooms upsert: ' + srRes.error.message);

  // 2. Ensure all 4 staff members exist
  const demoStaff = [
    { id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', showroom_id: showroomId, name: 'Muzammil (Owner)', pin: '1234', role: 'admin', is_active: true },
    { id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22', showroom_id: showroomId, name: 'Arjun Verma', pin: '1111', role: 'sales', is_active: true },
    { id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', showroom_id: showroomId, name: 'Karan Kapoor', pin: '2222', role: 'sales', is_active: true },
    { id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', showroom_id: showroomId, name: 'Rahul Sharma', pin: '3333', role: 'sales', is_active: true },
  ];
  const stRes = await supabase.from('staff').upsert(demoStaff, { onConflict: 'id' });
  if (stRes.error) console.warn('staff upsert warning:', stRes.error.message);

  // 3. Ensure all 8 flagship luxury furniture products exist
  const productRows = DEFAULT_PRODUCTS.map((p) => ({
    id: p.id,
    showroom_id: showroomId,
    name: p.name,
    price: p.price,
    material: p.material,
    dimensions: p.dimensions,
    more_info: p.more_info || null,
    category: p.category || 'Living Room',
    image_url: p.image_url,
    stock_quantity: p.stock_quantity ?? 2,
    is_active: p.is_active,
  }));
  const prRes = await supabase.from('products').upsert(productRows, { onConflict: 'id' });
  if (prRes.error) console.warn('products upsert warning:', prRes.error.message);

  // 4. Rich Demo Quotes (Today + This Week: Pending, Called, Sold, No Deal)
  const demoQuotes = [
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      showroom_id: showroomId,
      staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      staff_name: 'Arjun Verma',
      customer_name: 'Rajesh Khanna',
      customer_whatsapp: '9876543210',
      subtotal: 630000,
      discount_type: 'percentage',
      discount_value: 10,
      final_price: 567000,
      advance_deposit: 100000,
      order_notes: 'Left-facing chaise lounge in ivory Italian boucle; deliver after floor polishing.',
      items_summary: 'The Florence Bouclé Sectional + 1 more',
      items_count: 2,
      status: 'pending',
      created_at: getRelativeShowroomDate(0, 11, 20),
      updated_at: getRelativeShowroomDate(0, 11, 20),
      items: [
        { prod: DEFAULT_PRODUCTS[0], price: 385000, qty: 1 },
        { prod: DEFAULT_PRODUCTS[1], price: 245000, qty: 1 },
      ],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      showroom_id: showroomId,
      staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      staff_name: 'Arjun Verma',
      customer_name: 'Priya Sharma',
      customer_whatsapp: '9123456789',
      subtotal: 245000,
      discount_type: 'percentage',
      discount_value: 10,
      final_price: 220500,
      advance_deposit: 35000,
      order_notes: 'Confirm brass polish shade with interior designer.',
      items_summary: 'Verona Carrara Marble Dining Table',
      items_count: 1,
      status: 'pending',
      created_at: getRelativeShowroomDate(0, 12, 45),
      updated_at: getRelativeShowroomDate(0, 12, 45),
      items: [{ prod: DEFAULT_PRODUCTS[1], price: 245000, qty: 1 }],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      showroom_id: showroomId,
      staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      staff_name: 'Arjun Verma',
      customer_name: 'Amit Patel',
      customer_whatsapp: '9845012345',
      subtotal: 290000,
      discount_type: 'flat',
      discount_value: 15000,
      final_price: 275000,
      advance_deposit: 50000,
      order_notes: 'Include two Cognac throw pillows.',
      items_summary: 'Aurelia Cognac Leather Lounge Chair + 1 more',
      items_count: 2,
      status: 'pending',
      created_at: getRelativeShowroomDate(1, 16, 15),
      updated_at: getRelativeShowroomDate(1, 16, 15),
      items: [
        { prod: DEFAULT_PRODUCTS[2], price: 115000, qty: 1 },
        { prod: DEFAULT_PRODUCTS[5], price: 175000, qty: 1 },
      ],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44',
      showroom_id: showroomId,
      staff_id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      staff_name: 'Karan Kapoor',
      customer_name: 'Kavita Singhania',
      customer_whatsapp: '9988776655',
      subtotal: 145000,
      discount_type: 'flat',
      discount_value: 7000,
      final_price: 138000,
      advance_deposit: 25000,
      order_notes: 'Gold steel base finish requested.',
      items_summary: 'Sorrento Velvet Accent Chaise',
      items_count: 1,
      status: 'contacted',
      created_at: getRelativeShowroomDate(0, 14, 10),
      updated_at: getRelativeShowroomDate(0, 15, 0),
      items: [{ prod: DEFAULT_PRODUCTS[6], price: 145000, qty: 1 }],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55',
      showroom_id: showroomId,
      staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      staff_name: 'Arjun Verma',
      customer_name: 'Zaid Merchant',
      customer_whatsapp: '9820556677',
      subtotal: 388000,
      discount_type: 'flat',
      discount_value: 28000,
      final_price: 360000,
      advance_deposit: 360000,
      order_notes: 'Full payment settled. Deliver Friday morning.',
      items_summary: 'Kyoto Low-Profile King Bedstead + 1 more',
      items_count: 2,
      status: 'closed',
      created_at: getRelativeShowroomDate(0, 10, 30),
      updated_at: getRelativeShowroomDate(0, 13, 20),
      items: [
        { prod: DEFAULT_PRODUCTS[3], price: 290000, qty: 1 },
        { prod: DEFAULT_PRODUCTS[4], price: 98000, qty: 1 },
      ],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66',
      showroom_id: showroomId,
      staff_id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      staff_name: 'Karan Kapoor',
      customer_name: 'Farhan Qureshi',
      customer_whatsapp: '9820123456',
      subtotal: 115000,
      discount_type: 'flat',
      discount_value: 5000,
      final_price: 110000,
      advance_deposit: 110000,
      order_notes: 'Same-day showroom pickup confirmed.',
      items_summary: 'Aurelia Cognac Leather Lounge Chair',
      items_count: 1,
      status: 'closed',
      created_at: getRelativeShowroomDate(0, 15, 45),
      updated_at: getRelativeShowroomDate(0, 16, 10),
      items: [{ prod: DEFAULT_PRODUCTS[2], price: 115000, qty: 1 }],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a77',
      showroom_id: showroomId,
      staff_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      staff_name: 'Muzammil (Owner)',
      customer_name: 'Meera Nair',
      customer_whatsapp: '9811223344',
      subtotal: 320000,
      discount_type: 'flat',
      discount_value: 15000,
      final_price: 305000,
      advance_deposit: 305000,
      order_notes: 'Includes custom wardrobe partition shelf.',
      items_summary: 'Royal Teak Master Wardrobe',
      items_count: 1,
      status: 'closed',
      created_at: getRelativeShowroomDate(2, 17, 15),
      updated_at: getRelativeShowroomDate(2, 18, 0),
      items: [{ prod: DEFAULT_PRODUCTS[7], price: 320000, qty: 1 }],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a88',
      showroom_id: showroomId,
      staff_id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      staff_name: 'Karan Kapoor',
      customer_name: 'Suresh Deshmukh',
      customer_whatsapp: '9766554433',
      subtotal: 175000,
      discount_type: 'flat',
      discount_value: 10000,
      final_price: 165000,
      advance_deposit: 165000,
      order_notes: 'Delivered to Vidyanagar Hubli.',
      items_summary: 'Monolith Fluted Oak Credenza',
      items_count: 1,
      status: 'closed',
      created_at: getRelativeShowroomDate(4, 15, 0),
      updated_at: getRelativeShowroomDate(4, 15, 30),
      items: [{ prod: DEFAULT_PRODUCTS[5], price: 175000, qty: 1 }],
    },
    {
      id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99',
      showroom_id: showroomId,
      staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      staff_name: 'Arjun Verma',
      customer_name: 'Imran Siddiqui',
      customer_whatsapp: '9833445566',
      subtotal: 290000,
      discount_type: 'flat',
      discount_value: 15000,
      final_price: 275000,
      advance_deposit: 0,
      order_notes: 'Client postponed purchase for next month.',
      items_summary: 'Kyoto Low-Profile King Bedstead',
      items_count: 1,
      status: 'no_deal',
      created_at: getRelativeShowroomDate(5, 13, 20),
      updated_at: getRelativeShowroomDate(5, 16, 45),
      items: [{ prod: DEFAULT_PRODUCTS[3], price: 290000, qty: 1 }],
    },
  ];

  for (const q of demoQuotes) {
    const { items, ...quoteRow } = q;
    const { error: qErr } = await supabase.from('quotes').upsert(quoteRow, { onConflict: 'id' });
    if (qErr) throw qErr;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      await supabase.from('quote_items').upsert(
        {
          id: `qi-${q.id.slice(-8)}-${i + 1}`,
          quote_id: q.id,
          product_id: it.prod.id,
          product_name: it.prod.name,
          product_material: it.prod.material,
          product_dimensions: it.prod.dimensions,
          product_more_info: it.prod.more_info || null,
          product_image_url: it.prod.image_url,
          price_at_time: it.price,
          quantity: it.qty,
        },
        { onConflict: 'id' }
      );
    }
  }

  // 5. Seed Active Follow-Ups for Sales Floor Morning Calls
  const followups = [
    {
      id: 'lead-1',
      showroom_id: showroomId,
      quote_id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      customer_name: 'Rajesh Khanna',
      customer_whatsapp: '9876543210',
      assigned_staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      assigned_staff_name: 'Arjun Verma',
      items_summary: 'The Florence Bouclé Sectional + 1 more',
      quoted_amount: 567000,
      status: 'pending',
      priority: 'high',
      manager_note: 'Loved the ivory bouclé fabric. Call to confirm delivery date & cushion pairing.',
      order_notes: 'Left-facing chaise lounge in ivory Italian boucle; deliver after floor polishing.',
      advance_deposit: 100000,
      scheduled_for: new Date().toISOString(),
      last_updated: new Date().toISOString(),
    },
    {
      id: 'lead-2',
      showroom_id: showroomId,
      quote_id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      customer_name: 'Priya Sharma',
      customer_whatsapp: '9123456789',
      assigned_staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      assigned_staff_name: 'Arjun Verma',
      items_summary: 'Verona Carrara Marble Dining Table',
      quoted_amount: 220500,
      status: 'pending',
      priority: 'high',
      manager_note: 'Checking dining space with interior designer. Call for final confirmation.',
      order_notes: 'Confirm brass polish shade with interior designer.',
      advance_deposit: 35000,
      scheduled_for: new Date().toISOString(),
      last_updated: new Date().toISOString(),
    },
    {
      id: 'lead-3',
      showroom_id: showroomId,
      quote_id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      customer_name: 'Amit Patel',
      customer_whatsapp: '9845012345',
      assigned_staff_id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      assigned_staff_name: 'Arjun Verma',
      items_summary: 'Aurelia Cognac Leather Lounge Chair + 1 more',
      quoted_amount: 275000,
      status: 'pending',
      priority: 'medium',
      manager_note: 'Living room setup for new flat. Confirm measurement visit.',
      order_notes: 'Include two Cognac throw pillows.',
      advance_deposit: 50000,
      scheduled_for: new Date().toISOString(),
      last_updated: new Date().toISOString(),
    },
    {
      id: 'lead-4',
      showroom_id: showroomId,
      quote_id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44',
      customer_name: 'Kavita Singhania',
      customer_whatsapp: '9988776655',
      assigned_staff_id: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      assigned_staff_name: 'Karan Kapoor',
      items_summary: 'Sorrento Velvet Accent Chaise',
      quoted_amount: 138000,
      status: 'called_interested',
      priority: 'high',
      manager_note: 'Spoke on phone; re-confirm balance token payment today.',
      order_notes: 'Gold steel base finish requested.',
      advance_deposit: 25000,
      scheduled_for: new Date().toISOString(),
      last_updated: new Date().toISOString(),
    },
  ];
  await supabase.from('followups').upsert(followups, { onConflict: 'id' });

  // Print clean verification summary (zero secrets)
  for (const tbl of ['showrooms', 'staff', 'products', 'quotes', 'quote_items', 'followups']) {
    const { count } = await supabase.from(tbl).select('*', { count: 'exact', head: true });
    console.log(`✅ ${tbl}: ${count} rows`);
  }
}

seedDemoData()
  .then(() => {
    console.log('🎉 Demo data seeded cleanly into Supabase!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Seed error:', err.message || err);
    process.exit(1);
  });
