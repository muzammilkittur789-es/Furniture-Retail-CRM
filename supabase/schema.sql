-- ============================================================================
-- ALISHAN FURNITURES & MULTI-SHOWROOM SAAS DATABASE SCHEMA
-- Copy and paste this ENTIRE file into Supabase Dashboard -> SQL Editor -> Run
-- Safe to run multiple times (idempotent).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. SHOWROOMS TABLE (Multi-Tenant Workspaces & Subscription Status)
CREATE TABLE IF NOT EXISTS public.showrooms (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_code TEXT NOT NULL DEFAULT 'AF',
  tagline TEXT NOT NULL DEFAULT 'Luxury Living • Dining • Bedroom Collections',
  address TEXT NOT NULL DEFAULT 'Old Hubli Road, Karnataka',
  phone TEXT NOT NULL DEFAULT '7676482481',
  whatsapp_number TEXT NOT NULL DEFAULT '7676482481',
  owner_name TEXT NOT NULL DEFAULT 'Showroom Owner',
  subscription_status TEXT NOT NULL DEFAULT 'trial' CHECK (subscription_status IN ('trial', 'active', 'paused')),
  trial_ends_at TIMESTAMPTZ,
  plan_ends_at TIMESTAMPTZ,
  plan_name TEXT NOT NULL DEFAULT '15-Day Free Trial',
  logo_url TEXT,
  signature_url TEXT,
  signatory_name TEXT,
  signatory_title TEXT DEFAULT 'Authorized Signatory',
  encrypted_vault_key TEXT,
  vault_salt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe idempotent column additions for existing deployments
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS encrypted_vault_key TEXT;
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS vault_salt TEXT;
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS signature_url TEXT;
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS signatory_name TEXT;
ALTER TABLE public.showrooms ADD COLUMN IF NOT EXISTS signatory_title TEXT DEFAULT 'Authorized Signatory';

-- 2. STAFF TABLE (Owner & Salespeople PINs per Showroom - app stores salted scrypt:... hashes)
CREATE TABLE IF NOT EXISTS public.staff (
  id TEXT PRIMARY KEY,
  showroom_id TEXT NOT NULL REFERENCES public.showrooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  pin TEXT NOT NULL, -- Salted scrypt hash at rest (legacy seed plaintext auto-upgrades on login)
  role TEXT NOT NULL DEFAULT 'sales' CHECK (role IN ('admin', 'sales')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_showroom ON public.staff(showroom_id);

-- 3. PRODUCTS TABLE (Showroom Catalog & Stock)
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  showroom_id TEXT NOT NULL REFERENCES public.showrooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  material TEXT NOT NULL DEFAULT 'Solid Teak Wood',
  dimensions TEXT NOT NULL DEFAULT 'Standard Showroom Size',
  more_info TEXT,
  category TEXT NOT NULL DEFAULT 'Living Room',
  image_url TEXT NOT NULL,
  stock_quantity INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_showroom ON public.products(showroom_id);

-- 4. QUOTES TABLE (Customer Quotations & Deal Status)
CREATE TABLE IF NOT EXISTS public.quotes (
  id TEXT PRIMARY KEY,
  showroom_id TEXT NOT NULL REFERENCES public.showrooms(id) ON DELETE CASCADE,
  staff_id TEXT,
  staff_name TEXT NOT NULL DEFAULT 'Showroom Staff',
  customer_name TEXT DEFAULT 'Walk-in Customer',
  customer_whatsapp TEXT NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_type TEXT NOT NULL DEFAULT 'percentage' CHECK (discount_type IN ('percentage', 'flat')),
  discount_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
  final_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  advance_deposit NUMERIC(12, 2) DEFAULT 0,
  order_notes TEXT,
  items_summary TEXT DEFAULT 'Furniture Item',
  items_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'closed', 'no_deal')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotes_showroom_created ON public.quotes(showroom_id, created_at DESC);

-- 5. QUOTE ITEMS TABLE (Line Items with Snapshot Metadata)
CREATE TABLE IF NOT EXISTS public.quote_items (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  product_id TEXT,
  product_name TEXT NOT NULL,
  product_material TEXT,
  product_dimensions TEXT,
  product_more_info TEXT,
  product_image_url TEXT,
  price_at_time NUMERIC(12, 2) NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quote_items_quote ON public.quote_items(quote_id);

-- 6. FOLLOW-UPS TABLE (Assigned Customer Follow-Up Calls)
CREATE TABLE IF NOT EXISTS public.followups (
  id TEXT PRIMARY KEY,
  showroom_id TEXT NOT NULL REFERENCES public.showrooms(id) ON DELETE CASCADE,
  quote_id TEXT,
  customer_name TEXT NOT NULL DEFAULT 'Customer',
  customer_whatsapp TEXT NOT NULL,
  assigned_staff_id TEXT NOT NULL,
  assigned_staff_name TEXT NOT NULL,
  items_summary TEXT NOT NULL DEFAULT 'Furniture Item',
  quoted_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'called_interested', 'called_no_answer', 'deal_closed', 'lost')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('high', 'medium', 'normal')),
  manager_note TEXT NOT NULL DEFAULT '',
  order_notes TEXT,
  advance_deposit NUMERIC(12, 2),
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_followups_showroom ON public.followups(showroom_id, assigned_staff_id);

-- 7. PRODUCT HOLDS TABLE (24-Hour Anti-Collision Reservation)
CREATE TABLE IF NOT EXISTS public.product_holds (
  product_id TEXT PRIMARY KEY,
  showroom_id TEXT NOT NULL REFERENCES public.showrooms(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  locked_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

-- 8. ROW LEVEL SECURITY (Protect customer data & staff PINs from public browser access)
-- Server Actions use SUPABASE_SERVICE_ROLE_KEY which safely bypasses RLS on the server only.
ALTER TABLE public.showrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_holds ENABLE ROW LEVEL SECURITY;

-- 9. SUPABASE STORAGE BUCKET FOR FURNITURE PHOTOS
INSERT INTO storage.buckets (id, name, public)
VALUES ('furniture-images', 'furniture-images', TRUE)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public Read Furniture Images'
  ) THEN
    CREATE POLICY "Public Read Furniture Images"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'furniture-images');
  END IF;
END $$;

-- 10. SEED ALISHAN FURNITURES DEMO WORKSPACE
INSERT INTO public.showrooms (
  id, slug, name, short_code, tagline, address, phone, whatsapp_number,
  owner_name, subscription_status, plan_name
) VALUES (
  'alishan-showroom-001',
  'alishan',
  'Alishan Furnitures',
  'AF',
  'Luxury Living • Dining • Bedroom Collections',
  'Old Hubli Road, Karnataka',
  '7676482481',
  '7676482481',
  'Muzammil (Owner)',
  'active',
  'Flagship Showroom Demo'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.staff (id, showroom_id, name, pin, role, is_active) VALUES
  ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'alishan-showroom-001', 'Muzammil (Owner)', '1234', 'admin', TRUE),
  ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22', 'alishan-showroom-001', 'Arjun Verma', '1111', 'sales', TRUE),
  ('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', 'alishan-showroom-001', 'Karan Kapoor', '2222', 'sales', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, showroom_id, name, price, material, dimensions, more_info, category, image_url, stock_quantity, is_active) VALUES
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', 'alishan-showroom-001', 'The Florence Bouclé Sectional', 385000, 'Italian Bouclé & Smoked Oak Plinth', '340cm x 180cm x 78cm', '3-Seater L-Shape with Left Chaise', 'Living Room', 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1200&q=80', 2, TRUE),
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55', 'alishan-showroom-001', 'Verona Carrara Marble Dining Table', 245000, 'Honed Carrara Marble & Brushed Brass Trestle', '240cm x 110cm x 76cm', '6-Seater Solid Marble Top', 'Dining Room', 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=1200&q=80', 2, TRUE),
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66', 'alishan-showroom-001', 'Aurelia Cognac Leather Lounge Chair', 115000, 'Full-Grain Tuscan Leather & American Walnut', '88cm x 92cm x 82cm', 'Hand-stitched Lounge Chair', 'Living Room', 'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=1200&q=80', 4, TRUE),
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a77', 'alishan-showroom-001', 'Kyoto Low-Profile King Bedstead', 290000, 'Solid White American Ash & Belgian Linen', '215cm x 205cm x 95cm', 'King Size Platform Bed', 'Bedroom', 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80', 2, TRUE),
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a88', 'alishan-showroom-001', 'Tivoli Roman Travertine Coffee Table', 98000, 'Honed Natural Travertine Slab', '130cm x 80cm x 36cm', 'Hand-finished Stone Plinth', 'Coffee Tables & Storage', 'https://images.unsplash.com/photo-1533090161767-e6ffed986c88?auto=format&fit=crop&w=1200&q=80', 3, TRUE),
  ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99', 'alishan-showroom-001', 'Monolith Fluted Oak Credenza', 175000, 'Fumed Oak Veneer & Ribbed Cast Glass', '200cm x 50cm x 75cm', 'Soft-close Doors & Brass Hardware', 'Coffee Tables & Storage', 'https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=1200&q=80', 1, TRUE)
ON CONFLICT (id) DO NOTHING;
