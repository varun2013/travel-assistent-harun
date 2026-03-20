import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";
import { citiesMatch } from "@/lib/dateUtils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTE = "/api/itinerary";

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

// ─── GET /api/itinerary?tripId=<uuid>[&day=YYYY-MM-DD] ──────────────────────
export async function GET(req: NextRequest): Promise<Response> {
  const token = getBearerToken(req);

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "missing_auth" },
      { status: 401 }
    );
  }

  const supabase = createAuthClient(token);
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "server_config" },
      { status: 500 }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "no_user" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const tripId = searchParams.get("tripId");

  if (!tripId) {
    return NextResponse.json(
      { ok: false, error: "missing_trip_id" },
      { status: 400 }
    );
  }

  try {
    // Verify ownership of the trip first
    const { data: tripData, error: tripError } = await supabase
      .from("trips")
      .select("id")
      .eq("id", tripId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (tripError || !tripData) {
      return NextResponse.json(
        { ok: false, error: "trip_not_found" },
        { status: 404 }
      );
    }

    // Build query
    let query = supabase
      .from("itinerary_items")
      .select("*")
      .eq("trip_id", tripId)
      .eq("user_id", user.id)
      .order("day_date", { ascending: true })
      .order("start_time", { ascending: true, nullsFirst: false });

    const day = searchParams.get("day");
    if (day) {
      // Validate YYYY-MM-DD format
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        return NextResponse.json(
          { ok: false, error: "invalid_day_format", expected: "YYYY-MM-DD" },
          { status: 400 }
        );
      }
      query = query.eq("day_date", day);
    }

    const { data, error } = await query;

    if (error) {
      console.error(`[GET ${ROUTE}] Supabase error:`, error);

      if (error.code === "42P01") {
        return NextResponse.json(
          { ok: false, error: "table_missing", code: error.code },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code, message: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { ok: true, items: data ?? [] },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[GET ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}

// ─── POST /api/itinerary ────────────────────────────────────────────────────
export async function POST(req: NextRequest): Promise<Response> {
  const token = getBearerToken(req);

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "missing_auth" },
      { status: 401 }
    );
  }

  const supabase = createAuthClient(token);
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "server_config" },
      { status: 500 }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "no_user" },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_body" },
      { status: 400 }
    );
  }

  const { trip_id, day_date, start_time, end_time, item_type, title, location_name, notes, city, source } =
    body as {
      trip_id?: string;
      day_date?: string;
      start_time?: string | null;
      end_time?: string | null;
      item_type?: string;
      title?: string;
      location_name?: string | null;
      notes?: string | null;
      city?: string;
      source?: string;
    };

  // Validate required fields
  const missing: string[] = [];
  if (!trip_id) missing.push("trip_id");
  if (!day_date) missing.push("day_date");
  if (!title) missing.push("title");
  if (!item_type) missing.push("item_type");

  if (missing.length > 0) {
    return NextResponse.json(
      { ok: false, error: "missing_fields", fields: missing },
      { status: 400 }
    );
  }

  // Validate item_type
  const validTypes = ["place", "event", "meal", "transit"];
  if (!validTypes.includes(item_type!)) {
    return NextResponse.json(
      { ok: false, error: "invalid_item_type", valid: validTypes },
      { status: 400 }
    );
  }

  // Validate day_date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day_date!)) {
    return NextResponse.json(
      { ok: false, error: "invalid_day_format", expected: "YYYY-MM-DD" },
      { status: 400 }
    );
  }

  try {
    // Verify trip ownership + get destination for city guard
    const { data: tripData, error: tripError } = await supabase
      .from("trips")
      .select("id, destination")
      .eq("id", trip_id!)
      .eq("user_id", user.id)
      .maybeSingle();

    if (tripError || !tripData) {
      return NextResponse.json(
        { ok: false, error: "trip_not_found" },
        { status: 404 }
      );
    }

    // City guard: if client sends city, enforce match
    if (city && !citiesMatch(city, tripData.destination)) {
      return NextResponse.json(
        {
          ok: false,
          error: "city_mismatch",
          itemCity: city,
          tripCity: tripData.destination,
        },
        { status: 400 }
      );
    }

    // Duplicate check: same trip + day + title + start_time
    let dupQuery = supabase
      .from("itinerary_items")
      .select("id, title, day_date")
      .eq("trip_id", trip_id!)
      .eq("user_id", user.id)
      .eq("day_date", day_date!)
      .eq("title", title!);

    if (start_time) {
      dupQuery = dupQuery.eq("start_time", start_time);
    } else {
      dupQuery = dupQuery.is("start_time", null);
    }

    const { data: existing } = await dupQuery.maybeSingle();

    if (existing) {
      return NextResponse.json({ ok: true, duplicate: true, item: existing });
    }

    const validSources = ["manual", "saved", "liked", "explore", "sample"];
    const insertPayload = {
      trip_id: trip_id!,
      user_id: user.id,
      day_date: day_date!,
      start_time: start_time ?? null,
      end_time: end_time ?? null,
      item_type: item_type!,
      title: title!,
      location_name: location_name ?? null,
      notes: notes ?? null,
      source: source && validSources.includes(source) ? source : "manual",
    };

    const { data, error } = await supabase
      .from("itinerary_items")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      console.error(`[POST ${ROUTE}] Insert error:`, error);
      return NextResponse.json(
        { ok: false, error: "insert_failed", code: error.code, message: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, item: data }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[POST ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}
