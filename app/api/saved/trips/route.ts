import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

// ─── GET /api/saved/trips — list saved trips ──────────────────────────────
export async function GET(req: NextRequest) {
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

  try {
    // Join trip_saves with trips to get full trip data
    const { data, error } = await supabase
      .from("trip_saves")
      .select("id, created_at, trip_id, trips(*)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      // If table doesn't exist yet, return empty array gracefully
      if (error.code === "42P01" || error.message?.includes("trip_saves")) {
        return NextResponse.json({ ok: true, saves: [] });
      }
      console.error("[GET /api/saved/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    const saves = (data ?? []).map((row: Record<string, unknown>) => ({
      saveId: row.id,
      savedAt: row.created_at,
      tripId: row.trip_id,
      trip: row.trips ?? null,
    }));

    return NextResponse.json({ ok: true, saves });
  } catch (err) {
    console.error("[GET /api/saved/trips] Unexpected:", (err as Error).message);
    return NextResponse.json(
      { ok: false, error: "unexpected" },
      { status: 500 }
    );
  }
}

// ─── POST /api/saved/trips — save a trip ──────────────────────────────────
export async function POST(req: NextRequest) {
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

  let body: { trip_id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }

  if (!body.trip_id) {
    return NextResponse.json({ ok: false, error: "trip_id_required" }, { status: 400 });
  }

  try {
    const { data, error } = await supabase
      .from("trip_saves")
      .upsert(
        { user_id: user.id, trip_id: body.trip_id },
        { onConflict: "user_id,trip_id" }
      )
      .select()
      .single();

    if (error) {
      // Table missing — instruct to run migration
      if (error.code === "42P01") {
        return NextResponse.json(
          { ok: false, error: "table_missing", message: "trip_saves table does not exist. Run the migration." },
          { status: 500 }
        );
      }
      console.error("[POST /api/saved/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, save: data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/saved/trips] Unexpected:", (err as Error).message);
    return NextResponse.json({ ok: false, error: "unexpected" }, { status: 500 });
  }
}

// ─── DELETE /api/saved/trips?trip_id=... — unsave a trip ──────────────────
export async function DELETE(req: NextRequest) {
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

  const tripId = req.nextUrl.searchParams.get("trip_id");
  if (!tripId) {
    return NextResponse.json({ ok: false, error: "trip_id_required" }, { status: 400 });
  }

  try {
    const { error } = await supabase
      .from("trip_saves")
      .delete()
      .eq("user_id", user.id)
      .eq("trip_id", tripId);

    if (error) {
      if (error.code === "42P01") {
        return NextResponse.json({ ok: true }); // table doesn't exist = nothing to delete
      }
      console.error("[DELETE /api/saved/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/saved/trips] Unexpected:", (err as Error).message);
    return NextResponse.json({ ok: false, error: "unexpected" }, { status: 500 });
  }
}
