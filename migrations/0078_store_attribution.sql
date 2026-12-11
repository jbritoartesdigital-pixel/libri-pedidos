-- Optional consented first-touch attribution and product interest.
-- All records follow the existing 90-day journey retention and deletion.
CREATE TABLE IF NOT EXISTS v3_store_journey_attribution (
 journey_id TEXT PRIMARY KEY REFERENCES v3_store_journeys(id) ON DELETE CASCADE,
 source TEXT NOT NULL CHECK(source IN ('instagram','facebook','meta','whatsapp','google','tiktok','pinterest','libri','email','other','unknown')),
 medium TEXT NOT NULL CHECK(medium IN ('paid','organic','referral','email','unknown')),
 country TEXT NOT NULL DEFAULT '',
 region TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT '',
 device TEXT NOT NULL CHECK(device IN ('mobile','desktop','tablet','unknown')),
 recorded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS v3_store_journey_products (
 journey_id TEXT NOT NULL REFERENCES v3_store_journeys(id) ON DELETE CASCADE,
 product_code TEXT NOT NULL,
 viewed INTEGER NOT NULL DEFAULT 0 CHECK(viewed IN (0,1)),
 selected INTEGER NOT NULL DEFAULT 0 CHECK(selected IN (0,1)),
 PRIMARY KEY(journey_id,product_code)
);
CREATE INDEX IF NOT EXISTS idx_store_journey_products_code ON v3_store_journey_products(product_code);
