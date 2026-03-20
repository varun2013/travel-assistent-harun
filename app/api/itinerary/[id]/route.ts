import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTE = "/api/itinerary/[id]";

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

type AuthOk = { supabase: SupabaseClient; user: User };

/** Returns a NextResponse on failure, or { supabase, user } on success. */
async function authenticate(
  req: NextRequest
): Promise<NextResponse | AuthOk> {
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

  return { supabase, user };
}

// ─── PATCH /api/itinerary/:id ───────────────────────────────────────────────
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { supabase, user } = auth;
  const itemId = params.id;

  if (!itemId) {
    return NextResponse.json(
      { ok: false, error: "invalid_id" },
      { status: 400 }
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

  // Only allow updating safe fields
  const allowedFields = [
    "day_date", "start_time", "end_time", "item_type",
    "title", "location_name", "notes",
  ];
  const updates: Record<string, unknown> = {};
  for (const key of allowedFields) {
    if (key in body) {
      updates[key] = body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { ok: false, error: "no_updates" },
      { status: 400 }
    );
  }

  // Validate item_type if provided
  if (updates.item_type) {
    const validTypes = ["place", "event", "meal", "transit"];
    if (!validTypes.includes(updates.item_type as string)) {
      return NextResponse.json(
        { ok: false, error: "invalid_item_type", valid: validTypes },
        { status: 400 }
      );
    }
  }

  try {
    const { data, error } = await supabase
      .from("itinerary_items")
      .update(updates)
      .eq("id", itemId)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error(`[PATCH ${ROUTE}] Error:`, error);
      return NextResponse.json(
        { ok: false, error: "update_failed", code: error.code },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { ok: false, error: "not_found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, item: data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[PATCH ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}

// ─── DELETE /api/itinerary/:id ──────────────────────────────────────────────
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
): Promise<Response> {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { supabase, user } = auth;
  const itemId = params.id;

  if (!itemId) {
    return NextResponse.json(
      { ok: false, error: "invalid_id" },
      { status: 400 }
    );
  }

  try {
    const { error, count } = await supabase
      .from("itinerary_items")
      .delete()
      .eq("id", itemId)
      .eq("user_id", user.id);

    if (error) {
      console.error(`[DELETE ${ROUTE}] Error:`, error);
      return NextResponse.json(
        { ok: false, error: "delete_failed", code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, deleted: count ?? 1 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[DELETE ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}
