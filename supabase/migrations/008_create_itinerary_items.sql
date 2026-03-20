-- ============================================================
-- Migration 008: Create itinerary_items table + RLS + indexes
-- ============================================================
-- This table was used by the API but never had a migration.
-- Safe to re-run: uses IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ============================================================

-- 1) Create the table
CREATE TABLE IF NOT EXISTS public.itinerary_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id        uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day_date       date NOT NULL,
  start_time     time WITHOUT TIME ZONE,    -- nullable
  end_time       time WITHOUT TIME ZONE,    -- nullable
  item_type      text NOT NULL CHECK (item_type IN ('place', 'event', 'meal', 'transit')),
  title          text NOT NULL,
  location_name  text,
  location_lat   double precision,
  location_lng   double precision,
  source         text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'saved', 'liked', 'explore', 'sample')),
  notes          text,
  created_at     timestamptz DEFAULT now()
);

-- 2) Enable RLS
ALTER TABLE public.itinerary_items ENABLE ROW LEVEL SECURITY;

-- 3) RLS Policies — user can only access own items for own trips
DROP POLICY IF EXISTS "select own itinerary items" ON public.itinerary_items;
CREATE POLICY "select own itinerary items"
  ON public.itinerary_items
  FOR SELECT
  USING (
    auth.uid() = user_id
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS "insert own itinerary items" ON public.itinerary_items;
CREATE POLICY "insert own itinerary items"
  ON public.itinerary_items
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS "update own itinerary items" ON public.itinerary_items;
CREATE POLICY "update own itinerary items"
  ON public.itinerary_items
  FOR UPDATE
  USING (
    auth.uid() = user_id
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS "delete own itinerary items" ON public.itinerary_items;
CREATE POLICY "delete own itinerary items"
  ON public.itinerary_items
  FOR DELETE
  USING (
    auth.uid() = user_id
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  );

-- 4) Indexes
CREATE INDEX IF NOT EXISTS idx_itinerary_items_trip_user
  ON public.itinerary_items (trip_id, user_id);

CREATE INDEX IF NOT EXISTS idx_itinerary_items_trip_day
  ON public.itinerary_items (trip_id, day_date);

-- 5) Duplicate prevention unique index
--    (trip_id, user_id, day_date, title, start_time)
--    Because start_time can be NULL, a plain UNIQUE constraint would
--    allow infinite NULLs. Two partial indexes cover both cases.
CREATE UNIQUE INDEX IF NOT EXISTS uq_itinerary_items_with_time
  ON public.itinerary_items (trip_id, user_id, day_date, title, start_time)
  WHERE start_time IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_itinerary_items_without_time
  ON public.itinerary_items (trip_id, user_id, day_date, title)
  WHERE start_time IS NULL;
