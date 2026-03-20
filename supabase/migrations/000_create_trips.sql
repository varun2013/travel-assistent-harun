-- ============================================================
-- trips table + RLS policies
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- ============================================================

-- 1) Create the table (if it doesn't exist)
CREATE TABLE IF NOT EXISTS public.trips (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  destination   text NOT NULL,
  start_date    date NOT NULL,
  end_date      date NOT NULL,
  budget        numeric,
  travelers     integer,
  preferences   text DEFAULT '',
  itinerary     jsonb,
  special_notes text DEFAULT '',
  created_at    timestamptz DEFAULT now()
);

-- 2) Enable RLS
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;

-- 3) Policies — users can only access their own trips
--    DROP IF EXISTS to allow re-running safely
DROP POLICY IF EXISTS "select own trips" ON public.trips;
CREATE POLICY "select own trips"
  ON public.trips
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert own trips" ON public.trips;
CREATE POLICY "insert own trips"
  ON public.trips
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update own trips" ON public.trips;
CREATE POLICY "update own trips"
  ON public.trips
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete own trips" ON public.trips;
CREATE POLICY "delete own trips"
  ON public.trips
  FOR DELETE
  USING (auth.uid() = user_id);

-- 4) Index for fast user lookup
CREATE INDEX IF NOT EXISTS idx_trips_user_id
  ON public.trips (user_id);
