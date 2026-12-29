BEGIN;

ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS ticket_id TEXT;

CREATE OR REPLACE FUNCTION assign_event_ticket_id()
RETURNS TRIGGER AS $$
DECLARE
  candidate TEXT;
  alphabet CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes BYTEA;
  i INTEGER;
BEGIN
  IF NEW.status = 'registered' AND
     (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR NEW.ticket_id IS NULL) THEN
    -- Serialize allocation per event, including allocations in concurrent transactions.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.event_id::text, 0));
    LOOP
      bytes := gen_random_bytes(6);
      candidate := '';
      FOR i IN 0..5 LOOP
        candidate := candidate || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
      END LOOP;
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM event_registrations
        WHERE event_id = NEW.event_id AND ticket_id = candidate
      );
    END LOOP;
    NEW.ticket_id := candidate;
  ELSIF NEW.status <> 'registered' THEN
    NEW.ticket_id := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS assign_event_ticket_id ON event_registrations;
CREATE TRIGGER assign_event_ticket_id
  BEFORE INSERT OR UPDATE OF status ON event_registrations
  FOR EACH ROW EXECUTE FUNCTION assign_event_ticket_id();

UPDATE event_registrations SET status = status
WHERE status = 'registered' AND ticket_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_ticket_id
  ON event_registrations(event_id, ticket_id) WHERE ticket_id IS NOT NULL;

COMMIT;
