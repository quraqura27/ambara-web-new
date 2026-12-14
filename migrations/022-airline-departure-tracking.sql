CREATE TABLE IF NOT EXISTS airline_tracking_checks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mawb text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL CHECK (outcome IN ('ok', 'restricted', 'unavailable')),
  retry_after timestamptz,
  departures jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS airline_tracking_checks_mawb_checked_idx
  ON airline_tracking_checks (mawb, checked_at DESC, id DESC);
