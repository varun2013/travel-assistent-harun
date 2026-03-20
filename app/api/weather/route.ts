import { NextRequest, NextResponse } from "next/server";

// Force Node.js runtime (not Edge) so process.env is fully available
export const runtime = "nodejs";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type WeatherCurrent = {
  tempC: number;
  description: string;
  icon: string;
};

type WeatherDaily = {
  dateISO: string;
  minC: number;
  maxC: number;
  icon: string;
  description: string;
};

type WeatherResponse = {
  location: { lat: number; lon: number };
  current: WeatherCurrent;
  daily: WeatherDaily[];
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function iconUrl(code: string): string {
  return `https://openweathermap.org/img/wn/${code}@2x.png`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------------ */
/*  GET /api/weather?lat=...&lon=...                                   */
/* ------------------------------------------------------------------ */

export async function GET(req: NextRequest) {
  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey) {
    console.error("[weather] OPENWEATHER_API_KEY env missing");
    return NextResponse.json(
      { error: "Weather not configured" },
      {
        status: 503,
        headers: { "x-weather-key-present": "0" },
      }
    );
  }

  const { searchParams } = new URL(req.url);
  const latStr = searchParams.get("lat");
  const lonStr = searchParams.get("lon");

  if (!latStr || !lonStr) {
    return NextResponse.json(
      { error: "Missing lat/lon query parameters" },
      { status: 400 }
    );
  }

  const lat = parseFloat(latStr);
  const lon = parseFloat(lonStr);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json(
      { error: "Invalid lat/lon values" },
      { status: 400 }
    );
  }

  try {
    // Fetch current weather + 5-day forecast in parallel
    const [currentRes, forecastRes] = await Promise.all([
      fetch(
        `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&lang=tr&appid=${apiKey}`,
        { next: { revalidate: 600 } }
      ),
      fetch(
        `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&units=metric&lang=tr&appid=${apiKey}`,
        { next: { revalidate: 600 } }
      ),
    ]);

    if (!currentRes.ok) {
      console.error("[weather] current fetch failed:", currentRes.status);
      return NextResponse.json(
        { error: "Weather provider error" },
        { status: 502 }
      );
    }

    if (!forecastRes.ok) {
      console.error("[weather] forecast fetch failed:", forecastRes.status);
      return NextResponse.json(
        { error: "Forecast provider error" },
        { status: 502 }
      );
    }

    const currentData = await currentRes.json();
    const forecastData = await forecastRes.json();

    // Parse current
    const current: WeatherCurrent = {
      tempC: Math.round(currentData.main.temp),
      description: capitalize(currentData.weather?.[0]?.description ?? ""),
      icon: iconUrl(currentData.weather?.[0]?.icon ?? "01d"),
    };

    // Parse 5-day forecast: group by day, pick midday entry or first
    const dailyMap = new Map<
      string,
      { minC: number; maxC: number; icon: string; description: string }
    >();

    for (const item of forecastData.list ?? []) {
      const date = item.dt_text?.split(" ")[0] as string | undefined;
      if (!date) continue;

      const temp = item.main?.temp as number;
      const existing = dailyMap.get(date);

      if (!existing) {
        dailyMap.set(date, {
          minC: Math.round(item.main.temp_min),
          maxC: Math.round(item.main.temp_max),
          icon: iconUrl(item.weather?.[0]?.icon ?? "01d"),
          description: capitalize(item.weather?.[0]?.description ?? ""),
        });
      } else {
        existing.minC = Math.min(existing.minC, Math.round(item.main.temp_min));
        existing.maxC = Math.max(existing.maxC, Math.round(item.main.temp_max));
        // Prefer midday (12:00) icon for representative weather
        const hour = item.dt_text?.split(" ")[1] ?? "";
        if (hour === "12:00:00") {
          existing.icon = iconUrl(item.weather?.[0]?.icon ?? "01d");
          existing.description = capitalize(
            item.weather?.[0]?.description ?? ""
          );
        }
      }
    }

    const today = new Date().toISOString().split("T")[0];
    const daily: WeatherDaily[] = Array.from(dailyMap.entries())
      .filter(([date]) => date > today)
      .slice(0, 5)
      .map(([date, d]) => ({
        dateISO: date,
        ...d,
      }));

    const result: WeatherResponse = {
      location: { lat, lon },
      current,
      daily,
    };

    return NextResponse.json(result, {
      headers: { "x-weather-key-present": "1" },
    });
  } catch (err) {
    console.error("[weather] unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to fetch weather data" },
      { status: 502 }
    );
  }
}
