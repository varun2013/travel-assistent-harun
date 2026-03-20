import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client using the service role key.
 * Returns null when the key is not configured (cache is skipped).
 */
function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

export interface NormalizedPlace {
  place_id: string;
  name: string;
  category: string;
  rating: number | null;
  user_ratings_total: number | null;
  price_level: number | null;
  address: string;
  lat: number;
  lng: number;
  photo_ref: string | null;
  open_now: boolean | null;
  source: "google";
}

const CACHE_TTL_HOURS = 24;

/**
 * Look up cached places for (city, type).
 * Returns the cached items array, or null if missing / expired.
 */
export async function getCachedPlaces(
  city: string,
  type: string
): Promise<NormalizedPlace[] | null> {
  const sb = getServiceClient();
  if (!sb) {
    console.warn("[placesCache] No service role key — skipping cache read");
    return null;
  }

  const { data, error } = await sb
    .from("place_cache")
    .select("payload, expires_at")
    .eq("city", city.toLowerCase())
    .eq("type", type)
    .single();

  if (error || !data) return null;

  // Check expiry
  if (new Date(data.expires_at) < new Date()) {
    return null; // expired
  }

  return data.payload as NormalizedPlace[];
}

/**
 * Upsert cached places for (city, type) with a 24-hour TTL.
 */
export async function setCachedPlaces(
  city: string,
  type: string,
  items: NormalizedPlace[]
): Promise<void> {
  const sb = getServiceClient();
  if (!sb) {
    console.warn("[placesCache] No service role key — skipping cache write");
    return;
  }

  const expiresAt = new Date(
    Date.now() + CACHE_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  const { error } = await sb.from("place_cache").upsert(
    {
      city: city.toLowerCase(),
      type,
      payload: items,
      expires_at: expiresAt,
    },
    { onConflict: "city,type" }
  );

  if (error) {
    console.error("[placesCache] Upsert failed:", error.code, error.message);
  }
}
