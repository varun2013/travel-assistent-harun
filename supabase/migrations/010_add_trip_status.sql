-- ============================================================
-- Migration 010: Add status, cancelled_at, cancel_reason to trips
-- ============================================================
-- Enables soft-cancel: trips are never hard-deleted.
-- status: 'active' (default) | 'completed' | 'cancelled'
-- Safe to re-run: uses IF NOT EXISTS / column existence checks.
-- ============================================================

-- 1) Add status column with default 'active'
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- 2) Add cancelled_at timestamp
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

-- 3) Add cancel_reason (optional user-provided reason)
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS cancel_reason text;

-- 4) Check constraint for valid statuses
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_status_check'
  ) THEN
    ALTER TABLE public.trips
      ADD CONSTRAINT trips_status_check
      CHECK (status IN ('active', 'completed', 'cancelled'));
  END IF;
END $$;

-- 5) Partial index for fast "active trips" queries (most common)
CREATE INDEX IF NOT EXISTS idx_trips_user_active
  ON public.trips (user_id, start_date DESC)
  WHERE status = 'active';

-- 6) Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
