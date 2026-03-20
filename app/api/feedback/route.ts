import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";

/** Extract Bearer token from the Authorization header. */
function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

// ─── GET /api/feedback ────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const token = getBearerToken(req);
  const hasAuthHeader = !!token;

  console.log("[GET /api/feedback] hasAuthHeader:", hasAuthHeader, "tokenLength:", token?.length ?? 0);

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

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  console.log("[GET /api/feedback] userId:", user?.id ?? "null", "authError:", authError?.message ?? "none");

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "no_user" },
      { status: 401 }
    );
  }

  const { data, error } = await supabase
    .from("feedback")
    .select("id, message, page_path, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("[GET /api/feedback] Select error:", error.code, error.message);
    return NextResponse.json(
      { ok: false, error: "select_failed", code: error.code, details: error.details, hint: error.hint },
      { status: 500 }
    );
  }

  console.log("[GET /api/feedback] Returning", data?.length ?? 0, "rows for userId:", user.id);
  return NextResponse.json(
    { ok: true, feedback: data ?? [] },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}

// ─── POST /api/feedback ───────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const token = getBearerToken(req);
  const hasAuthHeader = !!token;

  console.log("[POST /api/feedback] hasAuthHeader:", hasAuthHeader, "tokenLength:", token?.length ?? 0);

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

  console.log("[POST /api/feedback] userId:", user?.id ?? "null", "authError:", authError?.message ?? "none");

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "no_user" },
      { status: 401 }
    );
  }

  // Parse body — accept { message, page_path }
  let body: { message?: string; page_path?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_body" },
      { status: 400 }
    );
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json(
      { ok: false, error: "empty_message" },
      { status: 400 }
    );
  }

  // IMPORTANT: user_id is set from the verified JWT, never from the client body
  const insertPayload = {
    user_id: user.id,
    message,
    page_path: body.page_path || null,
  };

  console.log("[POST /api/feedback] Inserting for userId:", user.id, "messageLength:", message.length);

  const { data, error } = await supabase
    .from("feedback")
    .insert(insertPayload)
    .select("id, message, page_path, created_at")
    .single();

  if (error) {
    const isRLS = error.code === "42501";
    const status = isRLS ? 403 : 500;

    console.error("[POST /api/feedback] Insert error:", {
      insertErrorCode: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      userId: user.id,
    });

    return NextResponse.json(
      {
        ok: false,
        error: "insert_failed",
        code: error.code,
        details: error.details,
        hint: error.hint,
        userId: user.id,
      },
      { status }
    );
  }

  console.log("[POST /api/feedback] Inserted row:", data?.id, "for userId:", user.id);
  return NextResponse.json({ ok: true, inserted: data }, { status: 200 });
}
