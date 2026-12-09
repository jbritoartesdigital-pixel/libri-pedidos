-- Additive planning data. No changes to RSVP public flow.
CREATE TABLE IF NOT EXISTS rsvp_tables (
 id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
 name TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 500),
 UNIQUE(event_id,name)
);
CREATE TABLE IF NOT EXISTS rsvp_seats (
 member_id TEXT PRIMARY KEY REFERENCES guest_members(id) ON DELETE CASCADE,
 table_id TEXT NOT NULL REFERENCES rsvp_tables(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_rsvp_seats_table ON rsvp_seats(table_id);
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_insert BEFORE INSERT ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status='yes') THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM rsvp_seats WHERE table_id=NEW.table_id AND member_id<>NEW.member_id)>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_update BEFORE UPDATE OF table_id ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status='yes') THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM rsvp_seats WHERE table_id=NEW.table_id AND member_id<>NEW.member_id)>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;
CREATE TRIGGER IF NOT EXISTS rsvp_table_capacity BEFORE UPDATE OF capacity ON rsvp_tables WHEN NEW.capacity<(SELECT COUNT(*) FROM rsvp_seats WHERE table_id=OLD.id) BEGIN SELECT RAISE(ABORT,'TABLE_FULL'); END;
CREATE TABLE IF NOT EXISTS rsvp_member_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 member_id TEXT NOT NULL REFERENCES guest_members(id) ON DELETE CASCADE,
 previous_status TEXT, new_status TEXT NOT NULL,
 changed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rsvp_member_history ON rsvp_member_history(member_id,id);
CREATE TRIGGER IF NOT EXISTS rsvp_member_history_insert AFTER INSERT ON guest_members
 WHEN NEW.attendance_status IN ('yes','no') BEGIN
 INSERT INTO rsvp_member_history(member_id,previous_status,new_status,changed_at) VALUES(NEW.id,NULL,NEW.attendance_status,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER IF NOT EXISTS rsvp_member_history_update AFTER UPDATE OF attendance_status ON guest_members
 WHEN OLD.attendance_status<>NEW.attendance_status BEGIN
 INSERT INTO rsvp_member_history(member_id,previous_status,new_status,changed_at) VALUES(NEW.id,OLD.attendance_status,NEW.attendance_status,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
 DELETE FROM rsvp_seats WHERE member_id=NEW.id AND NEW.attendance_status<>'yes';
END;
CREATE TRIGGER IF NOT EXISTS rsvp_member_remove_seat AFTER UPDATE OF deleted_at ON guest_members WHEN NEW.deleted_at IS NOT NULL BEGIN DELETE FROM rsvp_seats WHERE member_id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS rsvp_guest_remove_seat AFTER UPDATE OF deleted_at ON guests WHEN NEW.deleted_at IS NOT NULL BEGIN DELETE FROM rsvp_seats WHERE member_id IN (SELECT id FROM guest_members WHERE guest_id=NEW.id); END;
CREATE TABLE IF NOT EXISTS rsvp_age_ranges(event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE, cutoffs TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS rsvp_planning_purge AFTER UPDATE OF guest_data_purged_at ON events WHEN NEW.guest_data_purged_at IS NOT NULL AND OLD.guest_data_purged_at IS NULL BEGIN
 DELETE FROM rsvp_tables WHERE event_id=NEW.id;
 DELETE FROM rsvp_age_ranges WHERE event_id=NEW.id;
END;
