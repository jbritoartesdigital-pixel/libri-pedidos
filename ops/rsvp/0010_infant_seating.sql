-- Infants aged 0–2 stay in the assigned household but require no seat.
DROP TRIGGER IF EXISTS rsvp_seat_validate_insert;
DROP TRIGGER IF EXISTS rsvp_seat_validate_update;
DROP TRIGGER IF EXISTS rsvp_table_capacity;
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_insert BEFORE INSERT ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status IN ('yes','pending')) THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM guest_members m WHERE m.id=NEW.member_id AND NOT (m.person_type='child' AND m.child_age IS NOT NULL AND m.child_age BETWEEN 0 AND 2)) AND (SELECT COUNT(*) FROM rsvp_seats s JOIN guest_members m ON m.id=s.member_id WHERE s.table_id=NEW.table_id AND s.member_id<>NEW.member_id AND NOT (m.person_type='child' AND m.child_age IS NOT NULL AND m.child_age BETWEEN 0 AND 2))>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;
CREATE TRIGGER IF NOT EXISTS rsvp_seat_validate_update BEFORE UPDATE OF table_id ON rsvp_seats BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_members m JOIN guests g ON g.id=m.guest_id JOIN rsvp_tables t ON t.id=NEW.table_id WHERE m.id=NEW.member_id AND m.event_id=t.event_id AND m.deleted_at IS NULL AND g.deleted_at IS NULL AND m.attendance_status IN ('yes','pending')) THEN RAISE(ABORT,'INVALID_SEAT') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM guest_members m WHERE m.id=NEW.member_id AND NOT (m.person_type='child' AND m.child_age IS NOT NULL AND m.child_age BETWEEN 0 AND 2)) AND (SELECT COUNT(*) FROM rsvp_seats s JOIN guest_members m ON m.id=s.member_id WHERE s.table_id=NEW.table_id AND s.member_id<>NEW.member_id AND NOT (m.person_type='child' AND m.child_age IS NOT NULL AND m.child_age BETWEEN 0 AND 2))>=(SELECT capacity FROM rsvp_tables WHERE id=NEW.table_id) THEN RAISE(ABORT,'TABLE_FULL') END;
END;

CREATE TRIGGER IF NOT EXISTS rsvp_table_capacity BEFORE UPDATE OF capacity ON rsvp_tables WHEN NEW.capacity<(SELECT COUNT(*) FROM rsvp_seats s JOIN guest_members m ON m.id=s.member_id WHERE s.table_id=OLD.id AND NOT (m.person_type='child' AND m.child_age IS NOT NULL AND m.child_age BETWEEN 0 AND 2)) BEGIN SELECT RAISE(ABORT,'TABLE_FULL'); END;
