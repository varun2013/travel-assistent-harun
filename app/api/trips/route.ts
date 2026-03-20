import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";

const ROUTE = "/api/trips";

/** Extract Bearer token from the Authorization header. */
function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

// ─── GET /api/trips ──────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const token = getBearerToken(req);
  const hasAuthHeader = !!token;

  console.log(`[GET ${ROUTE}] hasAuthHeader:`, hasAuthHeader, "tokenLength:", token?.length ?? 0);

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "missing_auth", hasAuthHeader },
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

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    console.log(`[GET ${ROUTE}] userId:`, user?.id ?? "null", "authError:", authError?.message ?? "none");

    if (authError || !user) {
      return NextResponse.json(
        { ok: false, error: "no_user" },
        { status: 401 }
      );
    }

    // Optional: filter by single trip ID
    const { searchParams } = new URL(req.url);
    const singleId = searchParams.get("id");

    let query = supabase
      .from("trips")
      .select("*")
      .eq("user_id", user.id);

    if (singleId) {
      // Single trip fetch: include any status (detail page needs all statuses)
      query = query.eq("id", singleId);
    } else {
      // List: filter by status group
      const statusFilter = searchParams.get("status");
      if (statusFilter === "past") {
        // Past trips: completed, archived, cancelled
        query = query.in("status", ["completed", "archived", "cancelled"]);
      } else {
        // Default: active only
        query = query.eq("status", "active");
      }
    }

    query = query.order("start_date", { ascending: false });

    const { data, error } = await query;

    if (error) {
      console.error(`[GET ${ROUTE}] Supabase error:`, {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
        userId: user.id,
      });

      if (error.code === "42501") {
        return NextResponse.json(
          { ok: false, error: "rls_denied", code: error.code, userId: user.id },
          { status: 403 }
        );
      }

      if (error.code === "42P01") {
        return NextResponse.json(
          { ok: false, error: "table_missing", code: error.code },
          { status: 500 }
        );
      }

      if (error.code === "PGRST205" || error.message?.includes("schema cache")) {
        return NextResponse.json(
          { ok: false, error: "schema_cache", code: error.code },
          { status: 503 }
        );
      }

      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code, details: error.details, hint: error.hint },
        { status: 500 }
      );
    }

    const trips = (data ?? []).map((row: Record<string, unknown>) => ({
      id: row.id,
      destination: row.destination,
      startDate: row.start_date,
      endDate: row.end_date,
      budget: row.budget != null ? String(row.budget) : "",
      travelers: row.travelers != null ? String(row.travelers) : "",
      preferences: (row.preferences as string) ?? "",
      specialNotes: (row.special_notes as string) ?? "",
      itinerary: row.itinerary ?? null,
      destinationLat: row.destination_lat ?? null,
      destinationLng: row.destination_lng ?? null,
      status: (row.status as string) ?? "active",
      cancelledAt: row.cancelled_at ?? null,
      archivedAt: row.archived_at ?? null,
    }));

    console.log(`[GET ${ROUTE}] Returning`, trips.length, "trips for userId:", user.id);

    return NextResponse.json(
      { ok: true, trips },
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

// ─── POST /api/trips ─────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const token = getBearerToken(req);
  const hasAuthHeader = !!token;

  console.log(`[POST ${ROUTE}] hasAuthHeader:`, hasAuthHeader, "tokenLength:", token?.length ?? 0);

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "missing_auth", hasAuthHeader },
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

  // Verify user from JWT
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  console.log(`[POST ${ROUTE}] userId:`, user?.id ?? "null", "authError:", authError?.message ?? "none");

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "no_user" },
      { status: 401 }
    );
  }

  // Parse body
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_body" },
      { status: 400 }
    );
  }

  const {
    destination, startDate, endDate, budget, travelers, preferences,
    itinerary, specialNotes, destinationPlaceId, destinationLat, destinationLng,
  } = body as {
    destination?: string;
    startDate?: string;
    endDate?: string;
    budget?: string | number;
    travelers?: string | number;
    preferences?: string;
    itinerary?: unknown;
    specialNotes?: string;
    destinationPlaceId?: string;
    destinationLat?: number;
    destinationLng?: number;
  };

  // Validate required fields
  const missing: string[] = [];
  if (!destination) missing.push("destination");
  if (!startDate) missing.push("startDate");
  if (!endDate) missing.push("endDate");

  if (missing.length > 0) {
    return NextResponse.json(
      { ok: false, error: "missing_fields", fields: missing },
      { status: 400 }
    );
  }

  // Server-side date validation
  const todayNorm = new Date();
  todayNorm.setHours(0, 0, 0, 0);
  const startNorm = new Date(startDate as string);
  startNorm.setHours(0, 0, 0, 0);
  const endNorm = new Date(endDate as string);
  endNorm.setHours(0, 0, 0, 0);

  if (startNorm < todayNorm) {
    return NextResponse.json(
      { ok: false, error: "start_date_in_past", message: "Geçmiş tarihe plan oluşturamazsın." },
      { status: 400 }
    );
  }

  if (endNorm < startNorm) {
    return NextResponse.json(
      { ok: false, error: "end_before_start", message: "Bitiş tarihi başlangıç tarihinden önce olamaz." },
      { status: 400 }
    );
  }

  try {
    const insertPayload: Record<string, unknown> = {
      destination,
      start_date: startDate,
      end_date: endDate,
      budget: budget ? Number(budget) : null,
      travelers: travelers ? Number(travelers) : null,
      preferences: preferences || "",
      user_id: user.id,
      special_notes: specialNotes || "",
      itinerary: itinerary ?? null,
    };

    if (destinationPlaceId) insertPayload.destination_place_id = destinationPlaceId;
    if (destinationLat != null) insertPayload.destination_lat = destinationLat;
    if (destinationLng != null) insertPayload.destination_lng = destinationLng;

    console.log(`[POST ${ROUTE}] Inserting for userId:`, user.id, "destination:", destination);

    const { data, error } = await supabase
      .from("trips")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      console.error(`[POST ${ROUTE}] Insert error:`, {
        insertErrorCode: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
        userId: user.id,
      });

      // Retry without geo columns if they don't exist yet
      if (
        error.code === "42703" &&
        (error.message?.includes("destination_") || error.hint?.includes("destination_"))
      ) {
        console.warn(`[POST ${ROUTE}] Retrying without geo columns...`);
        delete insertPayload.destination_place_id;
        delete insertPayload.destination_lat;
        delete insertPayload.destination_lng;

        const { data: retryData, error: retryError } = await supabase
          .from("trips")
          .insert(insertPayload)
          .select()
          .single();

        if (retryError) {
          return NextResponse.json(
            { ok: false, error: "insert_failed", code: retryError.code, details: retryError.details },
            { status: 500 }
          );
        }

        return NextResponse.json(
          {
            ok: true,
            trip: {
              id: retryData.id,
              destination: retryData.destination,
              startDate: retryData.start_date,
              endDate: retryData.end_date,
            },
            _warning: "Geo columns missing — run migration 003",
          },
          { status: 201 }
        );
      }

      const isRLS = error.code === "42501";

      return NextResponse.json(
        {
          ok: false,
          error: isRLS ? "rls_denied" : "insert_failed",
          code: error.code,
          details: error.details,
          hint: error.hint,
          userId: user.id,
        },
        { status: isRLS ? 403 : 500 }
      );
    }

    console.log(`[POST ${ROUTE}] Inserted trip:`, data.id, "for userId:", user.id);

    return NextResponse.json(
      {
        ok: true,
        trip: {
          id: data.id,
          destination: data.destination,
          startDate: data.start_date,
          endDate: data.end_date,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[POST ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}

// ─── PATCH /api/trips ────────────────────────────────────────────────────────
// Actions: cancel | archive | update_dates | update_basic
// Uses Supabase RPC functions with built-in ownership checks.
export async function PATCH(req: NextRequest): Promise<Response> {
  const token = getBearerToken(req);

  if (!token) {
    return NextResponse.json({ ok: false, error: "missing_auth" }, { status: 401 });
  }

  const supabase = createAuthClient(token);
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "server_config" }, { status: 500 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ ok: false, error: "no_user" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }

  const { tripId, action } = body as {
    tripId?: string;
    action?: string;
  };

  if (!tripId) {
    return NextResponse.json({ ok: false, error: "missing_trip_id" }, { status: 400 });
  }

  try {
    if (action === "cancel") {
      const { data, error } = await supabase.rpc("cancel_trip", { p_trip_id: tripId });
      if (error) {
        console.error(`[PATCH ${ROUTE}] cancel_trip RPC error:`, error);
        return NextResponse.json({ ok: false, error: "rpc_failed", code: error.code }, { status: 500 });
      }
      const result = data as { ok: boolean; error?: string; already?: boolean; cancelled?: boolean };
      if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.error ?? "cancel_failed" }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    if (action === "archive") {
      const { data, error } = await supabase.rpc("archive_trip", { p_trip_id: tripId });
      if (error) {
        console.error(`[PATCH ${ROUTE}] archive_trip RPC error:`, error);
        return NextResponse.json({ ok: false, error: "rpc_failed", code: error.code }, { status: 500 });
      }
      const result = data as { ok: boolean; error?: string; already?: boolean; archived?: boolean };
      if (!result.ok) {
        const status = result.error === "trip_not_found" ? 404 : 400;
        return NextResponse.json({ ok: false, error: result.error ?? "archive_failed" }, { status });
      }
      return NextResponse.json(result);
    }

    if (action === "update_dates") {
      const { startDate, endDate } = body as { startDate?: string; endDate?: string };
      if (!startDate || !endDate) {
        return NextResponse.json({ ok: false, error: "missing_dates" }, { status: 400 });
      }
      const { data, error } = await supabase.rpc("update_trip_dates", {
        p_trip_id: tripId,
        p_start_date: startDate,
        p_end_date: endDate,
      });
      if (error) {
        console.error(`[PATCH ${ROUTE}] update_trip_dates RPC error:`, error);
        return NextResponse.json({ ok: false, error: "rpc_failed", code: error.code }, { status: 500 });
      }
      const result = data as { ok: boolean; error?: string; updated?: boolean };
      if (!result.ok) {
        const status = result.error === "trip_not_found" ? 404
          : result.error === "trip_not_editable" ? 409 : 400;
        return NextResponse.json({ ok: false, error: result.error ?? "update_failed" }, { status });
      }
      return NextResponse.json(result);
    }

    if (action === "update_basic") {
      const {
        destination, budget, travelers, preferences, specialNotes,
        destinationPlaceId, destinationLat, destinationLng,
      } = body as {
        destination?: string;
        budget?: number;
        travelers?: number;
        preferences?: string;
        specialNotes?: string;
        destinationPlaceId?: string;
        destinationLat?: number;
        destinationLng?: number;
      };

      const { data, error } = await supabase.rpc("update_trip_basic", {
        p_trip_id: tripId,
        p_destination: destination ?? null,
        p_budget: budget ?? null,
        p_travelers: travelers ?? null,
        p_preferences: preferences ?? null,
        p_special_notes: specialNotes ?? null,
        p_destination_place_id: destinationPlaceId ?? null,
        p_destination_lat: destinationLat ?? null,
        p_destination_lng: destinationLng ?? null,
      });

      if (error) {
        console.error(`[PATCH ${ROUTE}] update_trip_basic RPC error:`, error);
        return NextResponse.json({ ok: false, error: "rpc_failed", code: error.code }, { status: 500 });
      }
      const result = data as { ok: boolean; error?: string; updated?: boolean };
      if (!result.ok) {
        const status = result.error === "trip_not_found" ? 404
          : result.error === "trip_not_editable" ? 409 : 400;
        return NextResponse.json({ ok: false, error: result.error ?? "update_failed" }, { status });
      }
      return NextResponse.json(result);
    }

    return NextResponse.json({ ok: false, error: "unsupported_action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[PATCH ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}
