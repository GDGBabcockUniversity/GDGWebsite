BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Events (admin-authored)
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  cover_image_url TEXT,
  location TEXT,
  starts_at TIMESTAMP WITH TIME ZONE NOT NULL,
  ends_at TIMESTAMP WITH TIME ZONE,
  capacity INTEGER, -- NULL = unlimited
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'ended', 'cancelled')),
  certificate_type TEXT NOT NULL DEFAULT 'participation'
    CHECK (certificate_type IN ('participation', 'completion')),
  created_by UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Registration (RSVP) — one per (event, user)
CREATE TABLE IF NOT EXISTS event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered', 'waitlisted', 'cancelled')),
  registered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  full_name TEXT,
  email TEXT NOT NULL,
  matric_no TEXT,
  department TEXT,
  UNIQUE (event_id, user_id)
);

-- Check-in — the attendance record that triggers a certificate
CREATE TABLE IF NOT EXISTS event_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  checked_in_by UUID,
  checked_in_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (event_id, user_id)
);

-- Certificates — issued on check-in, links to the cert-service artifact.
-- status tracks the fault-tolerant issuance flow (Workstream D): a row is
-- created 'pending' at check-in time and flipped to 'issued'/'failed' after
-- the (possibly retried) call to the cert service.
CREATE TABLE IF NOT EXISTS certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  cert_service_unique_id TEXT,
  download_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'issued', 'failed')),
  issued_at TIMESTAMP WITH TIME ZONE,
  is_shareable BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_events_slug ON events(slug);
CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);
CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id ON event_registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_event_registrations_user_id ON event_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_event_checkins_event_id ON event_checkins(event_id);
CREATE INDEX IF NOT EXISTS idx_event_checkins_user_id ON event_checkins(user_id);
CREATE INDEX IF NOT EXISTS idx_certificates_user_id ON certificates(user_id);

ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS ticket_code TEXT;

UPDATE event_registrations
SET ticket_code = encode(gen_random_bytes(16), 'hex')
WHERE status = 'registered' AND ticket_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_registrations_ticket_code
  ON event_registrations(ticket_code) WHERE ticket_code IS NOT NULL;

-- Issue a new code when a registration becomes active.
CREATE OR REPLACE FUNCTION sync_event_ticket_code()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'registered' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR NEW.ticket_code IS NULL THEN
      NEW.ticket_code := encode(gen_random_bytes(16), 'hex');
    END IF;
  ELSE
    NEW.ticket_code := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_event_ticket_code ON event_registrations;
CREATE TRIGGER sync_event_ticket_code
  BEFORE INSERT OR UPDATE OF status ON event_registrations
  FOR EACH ROW EXECUTE FUNCTION sync_event_ticket_code();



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
