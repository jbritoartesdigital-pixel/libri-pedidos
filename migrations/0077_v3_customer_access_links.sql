CREATE TABLE v3_customer_access_links (
 order_id INTEGER PRIMARY KEY REFERENCES v2_orders(id) ON DELETE CASCADE,
 links_json TEXT NOT NULL DEFAULT '{}',
 updated_at TEXT NOT NULL
);
