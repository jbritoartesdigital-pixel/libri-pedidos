-- Permit planning before RSVP, preserving capacity and history.
DROP TRIGGER IF EXISTS rsvp_seat_validate_insert;
DROP TRIGGER IF EXISTS rsvp_seat_validate_update;
DROP TRIGGER IF EXISTS rsvp_member_history_update;
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_insert BEFORE INSERT ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status IN ('yes','pending')) THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM rsvp_seats WHERE table_id=NEW.table_id AND member_id<>NEW.member_id)>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_update BEFORE UPDATE OF table_id ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status IN ('yes','pending')) THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN (SELECT COUNT(*) FROM rsvp_seats WHERE table_id=NEW.table_id AND member_id<>NEW.member_id)>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;
CREATE TRIGGER IF NOT EXISTS rsvp_member_history_update AFTER UPDATE OF attendance_status ON guest_members
 WHEN OLD.attendance_status<>NEW.attendance_status BEGIN
 INSERT INTO rsvp_member_history(member_id,previous_status,new_status,changed_at) VALUES(NEW.id,OLD.attendance_status,NEW.attendance_status,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
 DELETE FROM rsvp_seats WHERE member_id=NEW.id AND NEW.attendance_status='no';
END;
