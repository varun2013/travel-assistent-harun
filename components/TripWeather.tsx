"use client";

import { useEffect, useState } from "react";
import { CloudSun } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type WeatherCurrent = { tempC: number; description: string; icon: string };
type WeatherDaily = {
  dateISO: string;
  minC: number;
  maxC: number;
  icon: string;
  description: string;
};
type WeatherData = {
  current: WeatherCurrent;
  daily: WeatherDaily[];
};

type Props = {
  lat?: number | null;
  lon?: number | null;
  variant?: "compact" | "detail";
};

/* ------------------------------------------------------------------ */
/*  Cache (localStorage, 30 min TTL)                                   */
/* ------------------------------------------------------------------ */

const CACHE_TTL = 30 * 60 * 1000;

function cacheKey(lat: number, lon: number) {
  return `trip_weather_v1_${lat.toFixed(1)}_${lon.toFixed(1)}`;
}

function readCache(lat: number, lon: number): WeatherData | null {
  try {
    const raw = localStorage.getItem(cacheKey(lat, lon));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed._ts < CACHE_TTL) return parsed.data;
  } catch {}
  return null;
}

function writeCache(lat: number, lon: number, data: WeatherData) {
  try {
    localStorage.setItem(
      cacheKey(lat, lon),
      JSON.stringify({ data, _ts: Date.now() })
    );
  } catch {}
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", { weekday: "short", day: "numeric", month: "short" });
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function TripWeather({ lat, lon, variant = "compact" }: Props) {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (lat == null || lon == null) return;

    const cached = readCache(lat, lon);
    if (cached) {
      setWeather(cached);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch(`/api/weather?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => {
        if (cancelled) return;
        const w: WeatherData = { current: data.current, daily: data.daily };
        writeCache(lat, lon, w);
        setWeather(w);
      })
      .catch((err) => {
        if (!cancelled) console.warn("[TripWeather] fetch failed:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [lat, lon]);

  // No coordinates → hint
  if (lat == null || lon == null) {
    if (variant === "detail") {
      return (
        <div className="text-xs text-slate-400 dark:text-slate-500 py-2">
          <CloudSun className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
          Destinasyonu listeden seçerek hava durumunu görebilirsin.
        </div>
      );
    }
    return null;
  }

  // Loading
  if (loading && !weather) {
    return (
      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 animate-pulse mt-1.5">
        <CloudSun className="w-3.5 h-3.5" />
        <span>Hava durumu yükleniyor…</span>
      </div>
    );
  }

  if (!weather) return null;

  /* ---- Compact: single line on trip card ---- */
  if (variant === "compact") {
    return (
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
        <img
          src={weather.current.icon}
          alt={weather.current.description}
          className="w-5 h-5"
        />
        <span className="font-medium text-slate-600 dark:text-slate-300">
          Plan Havası
        </span>
        <span className="text-slate-300 dark:text-slate-600">·</span>
        <span>{weather.current.tempC}°C</span>
        <span className="text-slate-300 dark:text-slate-600">·</span>
        <span>{weather.current.description}</span>
      </div>
    );
  }

  /* ---- Detail: 5-day forecast list ---- */
  return (
    <div className="mt-4">
      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2 flex items-center gap-1.5">
        <CloudSun className="w-4 h-4 text-sky-500" />
        Plan Havası
      </h3>

      {/* Current */}
      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-3 pl-1">
        <img
          src={weather.current.icon}
          alt={weather.current.description}
          className="w-6 h-6"
        />
        <span className="font-medium">{weather.current.tempC}°C</span>
        <span className="text-slate-400">·</span>
        <span>{weather.current.description}</span>
      </div>

      {/* Daily forecast */}
      {weather.daily.length > 0 && (
        <div className="grid gap-1.5">
          {weather.daily.map((d) => (
            <div
              key={d.dateISO}
              className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 text-xs"
            >
              <span className="w-24 text-slate-600 dark:text-slate-300 font-medium">
                {formatDay(d.dateISO)}
              </span>
              <img
                src={d.icon}
                alt={d.description}
                className="w-5 h-5"
              />
              <span className="text-slate-500 dark:text-slate-400 flex-1 truncate">
                {d.description}
              </span>
              <span className="text-slate-700 dark:text-slate-200 font-medium tabular-nums">
                {d.minC}° / {d.maxC}°
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
