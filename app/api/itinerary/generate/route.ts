import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTE = "/api/itinerary/generate";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function getBearerToken(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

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

/* ------------------------------------------------------------------ */
/*  OpenAI structured output JSON schema                               */
/* ------------------------------------------------------------------ */

const ITINERARY_SCHEMA = {
  type: "json_schema" as const,
  name: "trip_itinerary",
  strict: true,
  schema: {
    type: "object",
    properties: {
      days: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string", description: "YYYY-MM-DD" },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  time:  { type: "string", description: "HH:MM (24h)" },
                  type:  { type: "string", enum: ["place", "food", "activity"] },
                  title: { type: "string", description: "Location or activity name" },
                  notes: { type: "string", description: "Short practical tip" },
                },
                required: ["time", "type", "title", "notes"],
                additionalProperties: false,
              },
            },
          },
          required: ["date", "items"],
          additionalProperties: false,
        },
      },
    },
    required: ["days"],
    additionalProperties: false,
  },
};

/** Map GPT type → DB item_type */
function mapItemType(gptType: string): "place" | "event" | "meal" | "transit" {
  switch (gptType) {
    case "food":     return "meal";
    case "activity": return "event";
    case "place":    return "place";
    default:         return "place";
  }
}

/* ------------------------------------------------------------------ */
/*  Build the planner prompt                                           */
/* ------------------------------------------------------------------ */

function buildPrompt(trip: {
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number | null;
  budget: number | null;
  preferences: string | null;
}): string {
  const days = dateRange(trip.start_date, trip.end_date);
  const numDays = days.length;

  let prompt = `Sen profesyonel bir seyahat planlayıcısısın.

Şehir: ${trip.destination}
Tarihler: ${trip.start_date} – ${trip.end_date} (${numDays} gün)`;

  if (trip.travelers) prompt += `\nKişi sayısı: ${trip.travelers}`;
  if (trip.budget) prompt += `\nBütçe: ${trip.budget.toLocaleString("tr-TR")} TL`;
  if (trip.preferences) prompt += `\nTercihler: ${trip.preferences}`;

  prompt += `

Kurallar:
- Her gün için TAM TARİH kullan (${days.map(d => `"${d}"`).join(", ")}).
- Her gün 3-5 etkinlik planla.
- Kronolojik sıra: sabah → öğlen → akşam.
- Gerçekçi seyahat akışı: birbirine yakın mekanları aynı zaman dilimine koy.
- Tekrar eden mekanlar olmasın.
- Yerel restoranlar ve gerçek mekan isimleri kullan.
- notes alanında kısa pratik ipucu ver (ör. "Online bilet al", "Erken git").
- Türkçe yaz.`;

  return prompt;
}

/* ------------------------------------------------------------------ */
/*  POST /api/itinerary/generate                                       */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest): Promise<Response> {
  /* ── Auth ─────────────────────────────────────────────────────────── */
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

  /* ── Parse body ───────────────────────────────────────────────────── */
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }

  const tripId = body.tripId as string | undefined;
  if (!tripId) {
    return NextResponse.json({ ok: false, error: "missing_trip_id" }, { status: 400 });
  }

  /* ── Env check ────────────────────────────────────────────────────── */
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(`[POST ${ROUTE}] OPENAI_API_KEY missing`);
    return NextResponse.json({ ok: false, error: "openai_not_configured" }, { status: 500 });
  }

  try {
    /* ── Fetch trip ───────────────────────────────────────────────── */
    const { data: trip, error: tripError } = await supabase
      .from("trips")
      .select("id, destination, start_date, end_date, travelers, budget, preferences")
      .eq("id", tripId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (tripError || !trip) {
      return NextResponse.json({ ok: false, error: "trip_not_found" }, { status: 404 });
    }

    /* ── Idempotency: check if AI items already exist ─────────── */
    const { count: existingCount } = await supabase
      .from("itinerary_items")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", tripId)
      .eq("user_id", user.id)
      .eq("source", "ai");

    if (existingCount && existingCount > 0) {
      return NextResponse.json({ ok: true, already_exists: true, days_generated: 0 });
    }

    /* ── Call OpenAI (Responses API with structured output) ────── */
    const prompt = buildPrompt(trip);

    const oaiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        instructions: "Return a structured travel itinerary in the exact JSON schema requested. Only output the JSON, nothing else.",
        input: [{ role: "user", content: prompt }],
        text: {
          format: ITINERARY_SCHEMA,
        },
        temperature: 0.7,
        max_output_tokens: 4000,
      }),
      signal: AbortSignal.timeout(60_000), // 60s timeout
    });

    if (!oaiRes.ok) {
      const errText = await oaiRes.text().catch(() => "");
      console.error(`[POST ${ROUTE}] OpenAI error:`, oaiRes.status, errText.slice(0, 500));

      if (oaiRes.status === 401) {
        return NextResponse.json({ ok: false, error: "openai_auth" }, { status: 502 });
      }
      if (oaiRes.status === 429) {
        return NextResponse.json({ ok: false, error: "rate_limit", message: "AI servisi yoğun, lütfen biraz sonra tekrar dene." }, { status: 429 });
      }

      return NextResponse.json(
        { ok: false, error: "openai_error", message: `OpenAI returned ${oaiRes.status}` },
        { status: 502 }
      );
    }

    /* ── Parse OpenAI response ────────────────────────────────── */
    const oaiData = await oaiRes.json();
    const rawText: string =
      oaiData.output_text ??
      oaiData?.output?.[0]?.content?.[0]?.text ??
      "";

    if (!rawText) {
      console.error(`[POST ${ROUTE}] Empty OpenAI response`, Object.keys(oaiData));
      return NextResponse.json({ ok: false, error: "empty_ai_response" }, { status: 502 });
    }

    let parsed: { days: Array<{ date: string; items: Array<{ time: string; type: string; title: string; notes: string }> }> };
    try {
      parsed = JSON.parse(rawText);
    } catch (parseErr) {
      console.error(`[POST ${ROUTE}] JSON parse failed:`, (parseErr as Error).message, rawText.slice(0, 200));
      return NextResponse.json({ ok: false, error: "invalid_ai_json" }, { status: 502 });
    }

    if (!Array.isArray(parsed.days) || parsed.days.length === 0) {
      console.error(`[POST ${ROUTE}] No days in parsed response`);
      return NextResponse.json({ ok: false, error: "no_days_in_response" }, { status: 502 });
    }

    /* ── Validate dates against trip range ─────────────────────── */
    const validDates = new Set(dateRange(trip.start_date, trip.end_date));

    /* ── Build DB rows ────────────────────────────────────────── */
    const rows: Record<string, unknown>[] = [];

    for (const day of parsed.days) {
      if (!day.date || !validDates.has(day.date)) continue;
      if (!Array.isArray(day.items)) continue;

      for (const item of day.items) {
        if (!item.title || !item.time) continue;

        // Validate HH:MM format
        const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(item.time);
        if (!timeMatch) continue;
        const hh = timeMatch[1].padStart(2, "0");
        const mm = timeMatch[2];
        const normalizedTime = `${hh}:${mm}`;

        rows.push({
          trip_id: tripId,
          user_id: user.id,
          day_date: day.date,
          start_time: normalizedTime,
          end_time: null,
          item_type: mapItemType(item.type),
          title: item.title.slice(0, 200),
          location_name: item.title.slice(0, 200),
          notes: item.notes ? item.notes.slice(0, 500) : null,
          source: "ai",
        });
      }
    }

    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "no_valid_items_generated" }, { status: 502 });
    }

    /* ── Insert into DB ────────────────────────────────────────── */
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

    const daysGenerated = new Set(rows.map(r => r.day_date as string)).size;

    return NextResponse.json(
      { ok: true, days_generated: daysGenerated, items_inserted: rows.length },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      console.error(`[POST ${ROUTE}] OpenAI timeout`);
      return NextResponse.json(
        { ok: false, error: "ai_timeout", message: "AI yanıt süresi aşıldı. Lütfen tekrar dene." },
        { status: 504 }
      );
    }

    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[POST ${ROUTE}] Unexpected:`, msg);
    return NextResponse.json(
      { ok: false, error: "unexpected", message: msg },
      { status: 500 }
    );
  }
}
