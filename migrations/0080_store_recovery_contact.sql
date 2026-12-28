-- Consentimento específico para atendimento de sacola não concluída.
-- Separado das análises pseudonimizadas e dos pedidos.
CREATE TABLE IF NOT EXISTS v3_store_recovery_contacts (
 recovery_id TEXT PRIMARY KEY CHECK(length(recovery_id)=32),
 customer_name TEXT NOT NULL,
 whatsapp TEXT NOT NULL,
 consent_version TEXT NOT NULL CHECK(consent_version='whatsapp-recovery-v1'),
 consented_at TEXT NOT NULL,
 last_seen_at TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 contacted_at TEXT
);
CREATE INDEX IF NOT EXISTS v3_store_recovery_contacts_eligible
 ON v3_store_recovery_contacts(active,last_seen_at);
