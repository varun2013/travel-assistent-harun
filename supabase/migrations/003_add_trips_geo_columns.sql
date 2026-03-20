-- ============================================================
-- Add geolocation columns to trips table
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New Query)
-- Safe to re-run: uses IF NOT EXISTS
-- ============================================================

ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS destination_place_id text;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS destination_lat double precision;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS destination_lng double precision;

-- Reload PostgREST schema cache so new columns are immediately visible
-- (prevents PGRST205 "Could not find the table in the schema cache" errors)
NOTIFY pgrst, 'reload schema';
