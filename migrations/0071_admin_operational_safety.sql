-- Persistent, bounded administrative controls. No customer records modified.
CREATE TABLE IF NOT EXISTS v2_admin_auth_attempts (
 scope TEXT NOT NULL, client_hash TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(scope,client_hash,bucket)
);
CREATE INDEX IF NOT EXISTS v2_admin_auth_attempts_bucket ON v2_admin_auth_attempts(bucket);
CREATE TABLE IF NOT EXISTS v2_admin_followups (
 order_id INTEGER PRIMARY KEY REFERENCES v2_orders(id) ON DELETE CASCADE,
 last_contact_at TEXT, next_contact_day TEXT, purpose TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS v2_admin_followups_due ON v2_admin_followups(next_contact_day);
CREATE TABLE IF NOT EXISTS v2_admin_followup_events (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES v2_orders(id) ON DELETE CASCADE,
 action TEXT NOT NULL, purpose TEXT NOT NULL DEFAULT '', next_contact_day TEXT, created_at TEXT NOT NULL,
 session_id INTEGER, device_label TEXT
);
CREATE TABLE IF NOT EXISTS v2_admin_sensitive_audit (
 id INTEGER PRIMARY KEY, route TEXT NOT NULL, method TEXT NOT NULL, session_id INTEGER,
 device_label TEXT, occurred_at TEXT NOT NULL, response_status INTEGER
);
CREATE INDEX IF NOT EXISTS v2_admin_sensitive_audit_time ON v2_admin_sensitive_audit(occurred_at);

-- Only reversible commercial fields; no tokens, contact information or PIX keys.
CREATE TABLE IF NOT EXISTS v2_admin_store_history(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,entity_key TEXT NOT NULL,before_json TEXT,after_json TEXT NOT NULL,changed_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS v2_admin_store_history_by_time ON v2_admin_store_history(id DESC);
CREATE TRIGGER IF NOT EXISTS v2_history_variant_update AFTER UPDATE ON v2_product_variants WHEN json_object('price_cents',OLD.price_cents) IS NOT json_object('price_cents',NEW.price_cents) BEGIN
 INSERT INTO v2_admin_store_history(kind,entity_key,before_json,after_json,changed_at) VALUES('variant',NEW.code,json_object('price_cents',OLD.price_cents),json_object('price_cents',NEW.price_cents),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER IF NOT EXISTS v2_history_addon_update AFTER UPDATE ON v2_addons WHEN json_object('price_cents',OLD.price_cents) IS NOT json_object('price_cents',NEW.price_cents) BEGIN
 INSERT INTO v2_admin_store_history(kind,entity_key,before_json,after_json,changed_at) VALUES('addon',NEW.code,json_object('price_cents',OLD.price_cents),json_object('price_cents',NEW.price_cents),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER IF NOT EXISTS v2_history_coupon_update AFTER UPDATE ON v2_coupons WHEN json_object('discount_type',OLD.discount_type,'discount_value',OLD.discount_value,'min_order_cents',OLD.min_order_cents,'max_uses',OLD.max_uses,'max_uses_per_customer',OLD.max_uses_per_customer,'valid_from',OLD.valid_from,'valid_until',OLD.valid_until,'active',OLD.active,'restrictions_json',OLD.restrictions_json) IS NOT json_object('discount_type',NEW.discount_type,'discount_value',NEW.discount_value,'min_order_cents',NEW.min_order_cents,'max_uses',NEW.max_uses,'max_uses_per_customer',NEW.max_uses_per_customer,'valid_from',NEW.valid_from,'valid_until',NEW.valid_until,'active',NEW.active,'restrictions_json',NEW.restrictions_json) BEGIN
 INSERT INTO v2_admin_store_history(kind,entity_key,before_json,after_json,changed_at) VALUES('coupon',NEW.code,json_object('discount_type',OLD.discount_type,'discount_value',OLD.discount_value,'min_order_cents',OLD.min_order_cents,'max_uses',OLD.max_uses,'max_uses_per_customer',OLD.max_uses_per_customer,'valid_from',OLD.valid_from,'valid_until',OLD.valid_until,'active',OLD.active,'restrictions_json',OLD.restrictions_json),json_object('discount_type',NEW.discount_type,'discount_value',NEW.discount_value,'min_order_cents',NEW.min_order_cents,'max_uses',NEW.max_uses,'max_uses_per_customer',NEW.max_uses_per_customer,'valid_from',NEW.valid_from,'valid_until',NEW.valid_until,'active',NEW.active,'restrictions_json',NEW.restrictions_json),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER IF NOT EXISTS v2_history_coupon_create AFTER INSERT ON v2_coupons BEGIN
 INSERT INTO v2_admin_store_history(kind,entity_key,before_json,after_json,changed_at) VALUES('coupon',NEW.code,NULL,json_object('discount_type',NEW.discount_type,'discount_value',NEW.discount_value,'min_order_cents',NEW.min_order_cents,'max_uses',NEW.max_uses,'max_uses_per_customer',NEW.max_uses_per_customer,'valid_from',NEW.valid_from,'valid_until',NEW.valid_until,'active',NEW.active,'restrictions_json',NEW.restrictions_json),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER IF NOT EXISTS v2_history_setting_update AFTER UPDATE ON v2_settings WHEN json_object('value',OLD.value) IS NOT json_object('value',NEW.value) AND NEW.key IN ('default_sellable_points_per_day_units','default_internal_buffer_points_per_day_units','recommended_delivery_days_before_event','urgency_percent','pix_deposit_percent','preview_expiry_hours','checkout_hold_minutes','mercado_pago_max_installments','gallery_max_upload_mb','monthly_revenue_goal_cents','production_costs_json','upload_retention_days') BEGIN
 INSERT INTO v2_admin_store_history(kind,entity_key,before_json,after_json,changed_at) VALUES('setting',NEW.key,json_object('value',OLD.value),json_object('value',NEW.value),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;

-- A confirmation is an administrative attestation, not independently verified consent.
ALTER TABLE v2_gallery_items ADD COLUMN authorization_confirmed_at TEXT;
