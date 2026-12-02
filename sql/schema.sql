-- Velora schema for Neon Postgres
-- Run once in Neon SQL Editor or via scripts/setup-db.js

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  col TEXT,
  price INTEGER NOT NULL,
  sale INTEGER,
  stock INTEGER NOT NULL DEFAULT 0,
  low_stock INTEGER NOT NULL DEFAULT 5,
  sku TEXT,
  img TEXT,
  url TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  no TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  district TEXT,
  address TEXT,
  note TEXT,
  pay TEXT,
  trx TEXT,
  items JSONB NOT NULL DEFAULT '[]',
  sub INTEGER NOT NULL DEFAULT 0,
  ship INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'placed',
  payment_status TEXT,
  payment_message TEXT,
  paid BOOLEAN DEFAULT FALSE,
  gateway TEXT,
  courier TEXT,
  tracking_id TEXT,
  history JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);
CREATE INDEX IF NOT EXISTS orders_phone_idx ON orders (phone);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default settings keys if empty
INSERT INTO settings (key, value) VALUES
  ('tracking', '{"fbPixelIds":[],"ga4":"","gtm":"","tiktok":"","currency":"BDT","events":{"ViewContent":true,"AddToCart":true,"InitiateCheckout":true,"Purchase":true,"Search":true}}'::jsonb),
  ('seo', '{"siteName":"Velora","siteUrl":"","defaultTitle":"Velora — Men''s Shirts","defaultDescription":"Premium men''s shirts. Free delivery over ৳3,000.","defaultOgImage":"assets/img/og.png","twitterHandle":"","pages":{},"robots":"User-agent: *\nAllow: /\nDisallow: /admin/\n","redirects":[]}'::jsonb)
ON CONFLICT (key) DO NOTHING;
