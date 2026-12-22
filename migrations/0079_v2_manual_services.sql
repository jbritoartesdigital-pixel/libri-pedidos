-- Serviços adicionais negociados manualmente em pedidos V2/legados.
-- A contratação original, pagamentos, briefing, status e agenda não são alterados.
CREATE TABLE IF NOT EXISTS v2_order_manual_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES v2_orders(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('product','retrospective')),
  catalog_code TEXT NOT NULL,
  variant_code TEXT,
  title TEXT NOT NULL,
  agreed_cents INTEGER NOT NULL CHECK(agreed_cents>0 AND agreed_cents<=100000000),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','paid')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK(delivery_status IN ('pending','delivered')),
  delivery_url TEXT,
  paid_at TEXT,
  delivered_at TEXT,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_v2_manual_services_order ON v2_order_manual_services(order_id,id);
