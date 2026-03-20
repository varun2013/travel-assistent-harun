-- ============================================================
-- Migration 011: Add archived status + RPC functions
-- ============================================================
-- Extends trip status: active | completed | archived | cancelled
-- Creates server-side RPC functions with ownership checks.
-- Safe to re-run.
-- ============================================================

-- 1) Add archived_at column
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- 2) Update CHECK constraint to include 'archived'
--    Must drop old and recreate (ALTER CONSTRAINT not supported for CHECK)
ALTER TABLE public.trips DROP CONSTRAINT IF EXISTS trips_status_check;
ALTER TABLE public.trips
  ADD CONSTRAINT trips_status_check
  CHECK (status IN ('active', 'completed', 'archived', 'cancelled'));

-- 3) Partial index for non-active trips (past view)
CREATE INDEX IF NOT EXISTS idx_trips_user_past
  ON public.trips (user_id, start_date DESC)
  WHERE status IN ('completed', 'archived', 'cancelled');

-- ============================================================
-- RPC: cancel_trip(p_trip_id uuid)
-- ============================================================
CREATE OR REPLACE FUNCTION public.cancel_trip(p_trip_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.trips%ROWTYPE;
BEGIN
  SELECT * INTO v_row
    FROM public.trips
    WHERE id = p_trip_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_found');
  END IF;

  IF v_row.status = 'cancelled' THEN
    RETURN json_build_object('ok', true, 'already', true);
  END IF;

  UPDATE public.trips
    SET status = 'cancelled',
        cancelled_at = now()
    WHERE id = p_trip_id AND user_id = auth.uid();

  RETURN json_build_object('ok', true, 'cancelled', true);
END;
$$;

-- ============================================================
-- RPC: archive_trip(p_trip_id uuid)
-- ============================================================
CREATE OR REPLACE FUNCTION public.archive_trip(p_trip_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.trips%ROWTYPE;
BEGIN
  SELECT * INTO v_row
    FROM public.trips
    WHERE id = p_trip_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_found');
  END IF;

  IF v_row.status = 'archived' THEN
    RETURN json_build_object('ok', true, 'already', true);
  END IF;

  IF v_row.status = 'cancelled' THEN
    RETURN json_build_object('ok', false, 'error', 'cannot_archive_cancelled');
  END IF;

  UPDATE public.trips
    SET status = 'archived',
        archived_at = now()
    WHERE id = p_trip_id AND user_id = auth.uid();

  RETURN json_build_object('ok', true, 'archived', true);
END;
$$;

-- ============================================================
-- RPC: update_trip_dates(p_trip_id, p_start_date, p_end_date)
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_trip_dates(
  p_trip_id   uuid,
  p_start_date date,
  p_end_date   date
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.trips%ROWTYPE;
BEGIN
  IF p_end_date < p_start_date THEN
    RETURN json_build_object('ok', false, 'error', 'end_before_start');
  END IF;

  SELECT * INTO v_row
    FROM public.trips
    WHERE id = p_trip_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_found');
  END IF;

  IF v_row.status IN ('cancelled', 'archived') THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_editable');
  END IF;

  UPDATE public.trips
    SET start_date = p_start_date,
        end_date   = p_end_date
    WHERE id = p_trip_id AND user_id = auth.uid();

  RETURN json_build_object('ok', true, 'updated', true);
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.cancel_trip(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_trip(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_trip_dates(uuid, date, date) TO authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
