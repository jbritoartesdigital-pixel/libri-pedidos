-- Private mapping: never expose the referrer's identity in the public coupon.
CREATE TABLE IF NOT EXISTS v3_referral_coupons (
 customer_id INTEGER PRIMARY KEY REFERENCES v2_customers(id),
 coupon_id INTEGER NOT NULL UNIQUE REFERENCES v2_coupons(id),
 source_order_id INTEGER REFERENCES v2_orders(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
