"use client";

import { useState, useCallback, useEffect } from "react";
import { CloudSun, MapPin, RotateCw, MapPinOff } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type WeatherData = {
  current: { tempC: number; description: string; icon: string };
};

type Status = "idle" | "loading" | "denied" | "error" | "not-configured" | "ready";

/* ------------------------------------------------------------------ */
/*  Cache helpers                                                      */
/* ------------------------------------------------------------------ */

const CACHE_TTL = 10 * 60 * 1000; // 10 min

function cacheKey(lat: number, lon: number) {
  return `weather_now_v1_${lat.toFixed(1)}_${lon.toFixed(1)}`;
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
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function WeatherNow() {
  const [status, setStatus] = useState<Status>("idle");
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [locationName, setLocationName] = useState<string>("");

  // Check permission state on mount so we can show "denied" immediately
  // instead of the user clicking and getting a silent failure.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((result) => {
        if (result.state === "denied") {
          setStatus("denied");
        }
        // Listen for changes (user may toggle in browser settings)
        result.addEventListener("change", () => {
          if (result.state === "denied") setStatus("denied");
          if (result.state === "granted" && status === "denied") setStatus("idle");
        });
      })
      .catch(() => {
        // permissions API not supported — stay idle, ask on click
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchWeather = useCallback(async (lat: number, lon: number) => {
    const cached = readCache(lat, lon);
    if (cached) {
      setWeather(cached);
      setStatus("ready");
      return;
    }

    try {
      const res = await fetch(
        `/api/weather?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`
      );

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (body?.error === "Weather not configured") {
          setStatus("not-configured");
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      const w: WeatherData = { current: data.current };
      writeCache(lat, lon, w);
      setWeather(w);
      setStatus("ready");
    } catch (err) {
      console.warn("[WeatherNow] fetch failed:", err);
      setStatus("error");
    }
  }, []);

  const requestLocation = useCallback(() => {
    setStatus("loading");
    if (!navigator.geolocation) {
      setStatus("denied");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLocationName(`${latitude.toFixed(1)}°, ${longitude.toFixed(1)}°`);
        fetchWeather(latitude, longitude);
      },
      (err) => {
        console.warn("[WeatherNow] geolocation error:", err.code, err.message);
        // code 1 = PERMISSION_DENIED, code 2 = POSITION_UNAVAILABLE, code 3 = TIMEOUT
        if (err.code === 1) {
          setStatus("denied");
        } else {
          setStatus("error");
        }
      },
      { timeout: 10000, maximumAge: 600_000 }
    );
  }, [fetchWeather]);

  /* ---- Render ---- */

  const btnClass =
    "inline-flex items-center gap-1 rounded-full border border-slate-300 dark:border-slate-600 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition";

  // Idle — show "Konumu Aç" button (no auto-request)
  if (status === "idle") {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <CloudSun className="w-4 h-4" />
        <span>Bulunduğun yerin hava durumunu gör</span>
        <button type="button" onClick={requestLocation} className={btnClass}>
          <MapPin className="w-3 h-3" />
          Konumu Aç
        </button>
      </div>
    );
  }

  // Loading
  if (status === "loading") {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 animate-pulse">
        <CloudSun className="w-4 h-4" />
        <span>Konum alınıyor…</span>
      </div>
    );
  }

  // Denied — show browser instructions
  if (status === "denied") {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <MapPinOff className="w-4 h-4 text-red-400" />
          <span>Konum izni reddedildi</span>
          <button type="button" onClick={requestLocation} className={btnClass}>
            <RotateCw className="w-3 h-3" />
            Yeniden dene
          </button>
        </div>
        <p className="text-[10px] text-slate-400 dark:text-slate-500 pl-6">
          Chrome: Adres çubuğundaki kilit ikonuna tıkla &rarr; Site ayarları &rarr; Konum: İzin ver &rarr; Sayfayı yenile
        </p>
      </div>
    );
  }

  // Not configured
  if (status === "not-configured") {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
        <CloudSun className="w-4 h-4" />
        <span>Hava durumu yapılandırılmamış</span>
      </div>
    );
  }

  // Error
  if (status === "error") {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <CloudSun className="w-4 h-4" />
        <span>Hava durumu alınamadı</span>
        <button type="button" onClick={requestLocation} className={btnClass}>
          <RotateCw className="w-3 h-3" />
          Tekrar dene
        </button>
      </div>
    );
  }

  // Ready
  if (!weather) return null;

  return (
    <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
      <img
        src={weather.current.icon}
        alt={weather.current.description}
        className="w-6 h-6"
      />
      <span className="font-medium">Şimdi</span>
      <span className="text-slate-400 dark:text-slate-500">&middot;</span>
      <span className="flex items-center gap-0.5">
        <MapPin className="w-3 h-3 text-amber-500" />
        {locationName}
      </span>
      <span className="text-slate-400 dark:text-slate-500">&middot;</span>
      <span>{weather.current.tempC}°C</span>
      <span className="text-slate-400 dark:text-slate-500">&middot;</span>
      <span className="text-slate-500 dark:text-slate-400">
        {weather.current.description}
      </span>
    </div>
  );
}
