-- ============================================================
-- travel_profiles table + RLS policies
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- ============================================================

-- 1) Create the table (if it doesn't exist)
CREATE TABLE IF NOT EXISTS public.travel_profiles (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  travel_with   text,
  trip_style    text,
  accommodation text,
  transport     text,
  car_rental    boolean DEFAULT false,
  food_style    text,
  budget_level  text,
  pace          text,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now(),

  CONSTRAINT travel_profiles_user_id_key UNIQUE (user_id)
);

-- 2) Enable RLS
ALTER TABLE public.travel_profiles ENABLE ROW LEVEL SECURITY;

-- 3) Policies — users can only access their own row
--    DROP IF EXISTS to allow re-running safely
DROP POLICY IF EXISTS "select own travel profile" ON public.travel_profiles;
CREATE POLICY "select own travel profile"
  ON public.travel_profiles
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert own travel profile" ON public.travel_profiles;
CREATE POLICY "insert own travel profile"
  ON public.travel_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update own travel profile" ON public.travel_profiles;
CREATE POLICY "update own travel profile"
  ON public.travel_profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4) Auto-update updated_at on changes
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS travel_profiles_set_updated_at ON public.travel_profiles;
CREATE TRIGGER travel_profiles_set_updated_at
  BEFORE UPDATE ON public.travel_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5) Index for fast user lookup
CREATE INDEX IF NOT EXISTS idx_travel_profiles_user_id
  ON public.travel_profiles (user_id);
