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
