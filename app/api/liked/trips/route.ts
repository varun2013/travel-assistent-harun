import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

// ─── GET /api/liked/trips — list liked trips ──────────────────────────────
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
    const { data, error } = await supabase
      .from("trip_likes")
      .select("id, created_at, trip_id, trips(*)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      if (error.code === "42P01" || error.message?.includes("trip_likes")) {
        return NextResponse.json({ ok: true, likes: [] });
      }
      console.error("[GET /api/liked/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    const likes = (data ?? []).map((row: Record<string, unknown>) => ({
      likeId: row.id,
      likedAt: row.created_at,
      tripId: row.trip_id,
      trip: row.trips ?? null,
    }));

    return NextResponse.json({ ok: true, likes });
  } catch (err) {
    console.error("[GET /api/liked/trips] Unexpected:", (err as Error).message);
    return NextResponse.json(
      { ok: false, error: "unexpected" },
      { status: 500 }
    );
  }
}

// ─── POST /api/liked/trips — like a trip ──────────────────────────────────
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
      .from("trip_likes")
      .upsert(
        { user_id: user.id, trip_id: body.trip_id },
        { onConflict: "user_id,trip_id" }
      )
      .select()
      .single();

    if (error) {
      if (error.code === "42P01") {
        return NextResponse.json(
          { ok: false, error: "table_missing", message: "trip_likes table does not exist. Run the migration." },
          { status: 500 }
        );
      }
      console.error("[POST /api/liked/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, like: data }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/liked/trips] Unexpected:", (err as Error).message);
    return NextResponse.json({ ok: false, error: "unexpected" }, { status: 500 });
  }
}

// ─── DELETE /api/liked/trips?trip_id=... — unlike a trip ──────────────────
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
      .from("trip_likes")
      .delete()
      .eq("user_id", user.id)
      .eq("trip_id", tripId);

    if (error) {
      if (error.code === "42P01") {
        return NextResponse.json({ ok: true });
      }
      console.error("[DELETE /api/liked/trips]", error.code, error.message);
      return NextResponse.json(
        { ok: false, error: "db_error", code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/liked/trips] Unexpected:", (err as Error).message);
    return NextResponse.json({ ok: false, error: "unexpected" }, { status: 500 });
  }
}
