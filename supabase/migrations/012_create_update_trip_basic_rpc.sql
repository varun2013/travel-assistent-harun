-- ============================================================
-- Migration 012: Create update_trip_basic RPC function
-- ============================================================
-- Updates trip meta: destination, budget, travelers, preferences,
-- special_notes, destination_place_id, destination_lat, destination_lng.
-- Only owner can update. Only active/archived trips are editable.
-- Does NOT touch itinerary (jsonb) — itinerary_items is separate.
-- Safe to re-run (CREATE OR REPLACE).
-- ============================================================

CREATE OR REPLACE FUNCTION public.update_trip_basic(
  p_trip_id              uuid,
  p_destination          text        DEFAULT NULL,
  p_budget               numeric     DEFAULT NULL,
  p_travelers            integer     DEFAULT NULL,
  p_preferences          text        DEFAULT NULL,
  p_special_notes        text        DEFAULT NULL,
  p_destination_place_id text        DEFAULT NULL,
  p_destination_lat      float8      DEFAULT NULL,
  p_destination_lng      float8      DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.trips%ROWTYPE;
BEGIN
  -- Ownership check
  SELECT * INTO v_row
    FROM public.trips
    WHERE id = p_trip_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_found');
  END IF;

  -- Only active or archived trips are editable
  IF v_row.status NOT IN ('active', 'archived') THEN
    RETURN json_build_object('ok', false, 'error', 'trip_not_editable');
  END IF;

  -- Update only provided (non-null) fields via COALESCE
  UPDATE public.trips SET
    destination            = COALESCE(p_destination,          destination),
    budget                 = COALESCE(p_budget,               budget),
    travelers              = COALESCE(p_travelers,            travelers),
    preferences            = COALESCE(p_preferences,          preferences),
    special_notes          = COALESCE(p_special_notes,        special_notes),
    destination_place_id   = COALESCE(p_destination_place_id, destination_place_id),
    destination_lat        = COALESCE(p_destination_lat,      destination_lat),
    destination_lng        = COALESCE(p_destination_lng,      destination_lng)
  WHERE id = p_trip_id AND user_id = auth.uid();

  RETURN json_build_object('ok', true, 'updated', true);
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.update_trip_basic(uuid, text, numeric, integer, text, text, text, float8, float8) TO authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
