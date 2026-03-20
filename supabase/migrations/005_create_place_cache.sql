-- Place cache table for server-side Google Places API results.
-- Accessed only via service role key (no RLS needed).
CREATE TABLE IF NOT EXISTS public.place_cache (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  city        text NOT NULL,
  type        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '[]'::jsonb,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz DEFAULT now(),
  UNIQUE (city, type)
);

-- Index for fast lookups by (city, type) + expiry check.
CREATE INDEX IF NOT EXISTS idx_place_cache_lookup
  ON public.place_cache (city, type, expires_at);
