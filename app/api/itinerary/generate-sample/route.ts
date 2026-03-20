import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTE = "/api/itinerary/generate-sample";

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

/* ------------------------------------------------------------------ */
/*  Sample item templates (rotates across days)                        */
/* ------------------------------------------------------------------ */

type Template = {
  item_type: "place" | "event" | "meal";
  title: string;
  location_name: string | null;
  start_time: string;
  end_time: string;
  notes: string | null;
};

const DAY_TEMPLATES: Template[][] = [
  // Pattern A
  [
    { item_type: "place", title: "Şehir merkezinde yürüyüş", location_name: "Şehir Merkezi", start_time: "10:00", end_time: "12:00", notes: "Rahat ayakkabı giy." },
    { item_type: "meal",  title: "Yerel lezzetleri dene",     location_name: "Yerel Restoran", start_time: "13:00", end_time: "14:00", notes: null },
    { item_type: "place", title: "Müze ziyareti",             location_name: "Şehir Müzesi",   start_time: "15:00", end_time: "17:00", notes: null },
  ],
  // Pattern B
  [
    { item_type: "event", title: "Sabah kahvaltısı & pazar gezisi", location_name: "Yerel Pazar", start_time: "09:00", end_time: "11:00", notes: "Taze meyve al." },
    { item_type: "place", title: "Tarihi bölge turu",               location_name: "Tarihi Merkez", start_time: "12:00", end_time: "14:30", notes: null },
    { item_type: "meal",  title: "Akşam yemeği",                    location_name: "Sahil Restoran", start_time: "19:00", end_time: "21:00", notes: "Deniz ürünleri önerilir." },
  ],
  // Pattern C
  [
    { item_type: "place", title: "Doğa yürüyüşü",         location_name: "Milli Park",       start_time: "08:00", end_time: "11:00", notes: "Su ve atıştırmalık al." },
    { item_type: "meal",  title: "Öğle yemeği molası",     location_name: "Köy Lokantası",    start_time: "12:30", end_time: "13:30", notes: null },
    { item_type: "event", title: "Yerel atölye deneyimi",  location_name: "Sanat Atölyesi",   start_time: "15:00", end_time: "17:00", notes: "Rezervasyon gerekebilir." },
  ],
];

/** Compute all YYYY-MM-DD strings in [start, end] inclusive. */
function dateRange(start: string, end: string): string[] {
  const days: string[] = [];
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const cur = new Date(sy, sm - 1, sd);
  const last = new Date(ey, em - 1, ed);

  while (cur <= last) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, "0");
    const d = String(cur.getDate()).padStart(2, "0");
    days.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

// ─── POST /api/itinerary/generate-sample ─────────────────────────────────────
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

  const tripId = body.tripId as string | undefined;
  if (!tripId) {
    return NextResponse.json(
      { ok: false, error: "missing_trip_id" },
      { status: 400 }
    );
  }

  try {
    // Verify trip ownership and get dates
    const { data: trip, error: tripError } = await supabase
      .from("trips")
      .select("id, start_date, end_date")
      .eq("id", tripId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (tripError || !trip) {
      return NextResponse.json(
        { ok: false, error: "trip_not_found" },
        { status: 404 }
      );
    }

    // Idempotency: check if sample items already exist
    const { count: existingCount } = await supabase
      .from("itinerary_items")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", tripId)
      .eq("user_id", user.id)
      .eq("source", "sample");

    if (existingCount && existingCount > 0) {
      return NextResponse.json({ ok: true, inserted: 0, already: true });
    }

    // Generate items for each day
    const days = dateRange(trip.start_date, trip.end_date);
    const rows: Record<string, unknown>[] = [];

    for (let i = 0; i < days.length; i++) {
      const templates = DAY_TEMPLATES[i % DAY_TEMPLATES.length];
      for (const tmpl of templates) {
        rows.push({
          trip_id: tripId,
          user_id: user.id,
          day_date: days[i],
          start_time: tmpl.start_time,
          end_time: tmpl.end_time,
          item_type: tmpl.item_type,
          title: tmpl.title,
          location_name: tmpl.location_name,
          notes: tmpl.notes,
          source: "sample",
        });
      }
    }

    if (rows.length === 0) {
      return NextResponse.json({ ok: true, inserted: 0 });
    }

    const { error: insertError } = await supabase
      .from("itinerary_items")
      .insert(rows);

    if (insertError) {
      console.error(`[POST ${ROUTE}] Insert error:`, insertError);
      return NextResponse.json(
        { ok: false, error: "insert_failed", code: insertError.code, message: insertError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, inserted: rows.length }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[POST ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}
