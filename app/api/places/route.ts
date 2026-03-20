import { NextRequest, NextResponse } from "next/server";
import {
  getCachedPlaces,
  setCachedPlaces,
  type NormalizedPlace,
} from "@/lib/placesCache";

export const runtime = "nodejs";

const ALLOWED_TYPES = ["restaurant", "cafe", "tourist_attraction"] as const;
type PlaceType = (typeof ALLOWED_TYPES)[number];

const MAX_LIMIT = 40;
const DEFAULT_LIMIT = 20;

// ─── GET /api/places ─────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  // --- Validate inputs ---
  const city = searchParams.get("city")?.trim() || "";
  if (!city) {
    return NextResponse.json(
      { ok: false, error: "missing_city", message: "Query param 'city' is required." },
      { status: 400 }
    );
  }

  const typeParam = searchParams.get("type")?.trim() || "restaurant";
  if (!ALLOWED_TYPES.includes(typeParam as PlaceType)) {
    return NextResponse.json(
      {
        ok: false,
        error: "invalid_type",
        message: `Type must be one of: ${ALLOWED_TYPES.join(", ")}`,
      },
      { status: 400 }
    );
  }
  const type = typeParam as PlaceType;

  const limitRaw = searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (limitRaw) {
    const parsed = parseInt(limitRaw, 10);
    if (isNaN(parsed) || parsed < 1) {
      return NextResponse.json(
        { ok: false, error: "invalid_limit", message: "Limit must be a positive integer." },
        { status: 400 }
      );
    }
    limit = Math.min(parsed, MAX_LIMIT);
  }

  // --- Check cache ---
  try {
    const cached = await getCachedPlaces(city, type);
    if (cached) {
      console.log(`[GET /api/places] Cache HIT for city="${city}" type="${type}" (${cached.length} items)`);
      return NextResponse.json(
        { ok: true, items: cached.slice(0, limit), cached: true },
        { headers: { "Cache-Control": "public, max-age=300" } }
      );
    }
  } catch (err) {
    // Cache read failed — continue without cache
    console.warn("[GET /api/places] Cache read error:", err instanceof Error ? err.message : err);
  }

  // --- Call Google Places API ---
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "server_config", message: "Google Maps API key not configured." },
      { status: 500 }
    );
  }

  const typeLabel: Record<PlaceType, string> = {
    restaurant: "restaurants",
    cafe: "cafes",
    tourist_attraction: "tourist attractions",
  };

  const query = `${typeLabel[type]} in ${city}`;
  const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(
    query
  )}&type=${type}&key=${apiKey}`;

  let googleData: Record<string, unknown>;
  try {
    const res = await fetch(url, { cache: "no-store" });

    if (!res.ok) {
      console.error("[GET /api/places] Google HTTP error:", res.status);
      return NextResponse.json(
        { ok: false, error: "google_error", message: "Google Places API returned an error." },
        { status: 502 }
      );
    }

    googleData = (await res.json()) as Record<string, unknown>;
  } catch (err) {
    console.error("[GET /api/places] Google fetch failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: "google_fetch_failed", message: "Could not reach Google Places API." },
      { status: 502 }
    );
  }

  const status = googleData.status as string;
  if (status === "REQUEST_DENIED" || status === "OVER_QUERY_LIMIT") {
    console.error("[GET /api/places] Google status:", status, "error_message:", googleData.error_message);
    return NextResponse.json(
      { ok: false, error: "google_denied", message: "Google API request denied or rate limited." },
      { status: 502 }
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const results = (googleData.results ?? []) as any[];

  // --- Normalize ---
  const items: NormalizedPlace[] = results.map((r) => ({
    place_id: r.place_id ?? "",
    name: r.name ?? "",
    category: type,
    rating: r.rating ?? null,
    user_ratings_total: r.user_ratings_total ?? null,
    price_level: r.price_level ?? null,
    address: r.formatted_address ?? "",
    lat: r.geometry?.location?.lat ?? 0,
    lng: r.geometry?.location?.lng ?? 0,
    photo_ref: r.photos?.[0]?.photo_reference ?? null,
    open_now: r.opening_hours?.open_now ?? null,
    source: "google" as const,
  }));

  console.log(
    `[GET /api/places] Google returned ${results.length} results for city="${city}" type="${type}"`
  );

  // --- Write cache (fire-and-forget) ---
  if (items.length > 0) {
    setCachedPlaces(city, type, items).catch((err) => {
      console.warn("[GET /api/places] Cache write error:", err instanceof Error ? err.message : err);
    });
  }

  return NextResponse.json(
    { ok: true, items: items.slice(0, limit), cached: false },
    { headers: { "Cache-Control": "public, max-age=300" } }
  );
}
