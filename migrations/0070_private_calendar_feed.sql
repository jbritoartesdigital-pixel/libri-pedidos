-- A revocable, read-only calendar subscription. Only a token hash is stored.
CREATE TABLE IF NOT EXISTS v3_calendar_feed (
 id INTEGER PRIMARY KEY CHECK(id=1),
 token_hash TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);