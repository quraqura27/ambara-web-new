ALTER TABLE airline_tracking_checks
  ADD COLUMN IF NOT EXISTS schedules jsonb NOT NULL DEFAULT '[]'::jsonb;
