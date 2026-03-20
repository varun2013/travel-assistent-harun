-- ============================================================
-- FIX: RLS policies for travel_profiles & trips
-- Problem: UPDATE policies were missing WITH CHECK clause,
--          which causes upsert operations to fail silently.
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- Safe to re-run: uses DROP POLICY IF EXISTS before each CREATE.
-- ============================================================

-- ========================
-- travel_profiles
-- ========================
ALTER TABLE public.travel_profiles ENABLE ROW LEVEL SECURITY;

-- SELECT: users can read their own row
DROP POLICY IF EXISTS "select own travel profile" ON public.travel_profiles;
CREATE POLICY "select own travel profile"
  ON public.travel_profiles
  FOR SELECT
  USING (auth.uid() = user_id);

-- INSERT: users can insert their own row
DROP POLICY IF EXISTS "insert own travel profile" ON public.travel_profiles;
CREATE POLICY "insert own travel profile"
  ON public.travel_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- UPDATE: users can update their own row (USING + WITH CHECK required for upsert)
DROP POLICY IF EXISTS "update own travel profile" ON public.travel_profiles;
CREATE POLICY "update own travel profile"
  ON public.travel_profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ========================
-- trips
-- ========================
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;

-- SELECT
DROP POLICY IF EXISTS "select own trips" ON public.trips;
CREATE POLICY "select own trips"
  ON public.trips
  FOR SELECT
  USING (auth.uid() = user_id);

-- INSERT
DROP POLICY IF EXISTS "insert own trips" ON public.trips;
CREATE POLICY "insert own trips"
  ON public.trips
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- UPDATE (USING + WITH CHECK required for upsert)
DROP POLICY IF EXISTS "update own trips" ON public.trips;
CREATE POLICY "update own trips"
  ON public.trips
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- DELETE
DROP POLICY IF EXISTS "delete own trips" ON public.trips;
CREATE POLICY "delete own trips"
  ON public.trips
  FOR DELETE
  USING (auth.uid() = user_id);

-- ========================
-- profiles (if exists)
-- ========================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

    EXECUTE 'DROP POLICY IF EXISTS "select own profile" ON public.profiles';
    EXECUTE 'CREATE POLICY "select own profile" ON public.profiles FOR SELECT USING (auth.uid() = id)';

    EXECUTE 'DROP POLICY IF EXISTS "insert own profile" ON public.profiles';
    EXECUTE 'CREATE POLICY "insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id)';

    EXECUTE 'DROP POLICY IF EXISTS "update own profile" ON public.profiles';
    EXECUTE 'CREATE POLICY "update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id)';
  END IF;
END $$;
