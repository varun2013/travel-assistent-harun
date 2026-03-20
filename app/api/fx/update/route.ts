import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET(req: Request) {
  // Basit koruma: sadece cron/secret ile çalışsın
  const { searchParams } = new URL(req.url);
  const secret = searchParams.get("secret");
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return NextResponse.json(
      { error: "Missing Supabase env vars" },
      { status: 500 }
    );
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false },
  });

  try {
    const base = "USD";
    const symbols = "TRY,EUR,GBP"; // şimdilik yeter
    const url = `https://api.exchangerate.host/latest?base=${base}&symbols=${symbols}`;

    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) {
      return NextResponse.json(
        { error: "FX provider error", status: r.status },
        { status: 502 }
      );
    }

    const json = await r.json();
    const rates = json?.rates;
    if (!rates || typeof rates !== "object") {
      return NextResponse.json({ error: "Bad FX payload" }, { status: 502 });
    }

    const { error } = await supabase.from("fx_rates").upsert(
      {
        base_currency: base,
        rates,
        fetched_at: new Date().toISOString(),
        source: "exchangerate.host",
      },
      { onConflict: "base_currency" }
    );

    if (error) {
      return NextResponse.json(
        { error: error.message, code: "DB_UPSERT_FAILED" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, base, rates }, { status: 200 });
  } catch (e: any) {
    return NextResponse.json(
      { error: String(e?.message ?? e), code: "FX_UPDATE_FAILED" },
      { status: 500 }
    );
  }
}
