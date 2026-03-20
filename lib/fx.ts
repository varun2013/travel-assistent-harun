// lib/fx.ts
// USD base rates for Pathory dashboard (with safe fallback + simple cache)

const CACHE_KEY = "fx_rates_usd_v1";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export type FxResult = {
  base: "USD";
  rates: Record<string, number>;
  fetchedAt: string; // ISO
};

const FALLBACK: FxResult = {
  base: "USD",
  rates: { TRY: 31.85, EUR: 0.92, GBP: 0.78 },
  fetchedAt: new Date(0).toISOString(),
};

function safeParseRate(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function readCache(): FxResult | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FxResult;
    if (!parsed?.fetchedAt || !parsed?.rates) return null;

    const age = Date.now() - new Date(parsed.fetchedAt).getTime();
    if (Number.isFinite(age) && age < CACHE_TTL_MS) return parsed;
  } catch {
    // ignore cache errors
  }
  return null;
}

function writeCache(data: FxResult) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export async function fetchUsdRates(): Promise<FxResult> {
  // 1) cache first
  const cached = readCache();
  if (cached) return cached;

  // 2) live fetch
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      // avoid aggressive caching surprises
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`FX HTTP ${res.status}`);
    }

    const json = await res.json();

    // open.er-api.com shape:
    // { result: "success", rates: { TRY: ..., EUR: ..., GBP: ... }, time_last_update_utc: ... }
    if (json?.result !== "success" || !json?.rates) {
      throw new Error(`FX API failed: ${JSON.stringify(json)?.slice(0, 120)}`);
    }

    const want = ["TRY", "EUR", "GBP"] as const;
    const rates: Record<string, number> = {};

    for (const k of want) {
      const n = safeParseRate(json.rates[k]);
      if (n == null) throw new Error(`Missing/invalid rate: ${k}`);
      rates[k] = n;
    }

    const data: FxResult = {
      base: "USD",
      rates,
      fetchedAt: new Date().toISOString(),
    };

    writeCache(data);
    return data;
  } catch (err) {
    console.warn("[fx] fetch failed, using fallback", err);

    const data: FxResult = {
      ...FALLBACK,
      fetchedAt: new Date().toISOString(),
    };

    writeCache(data);
    return data;
  }
}

// convenience helpers used by UI
export function convertUsdToTry(usd: number, usdTryRate: number) {
  return usd * usdTryRate;
}

export async function getUsdTryRate(): Promise<number> {
  const data = await fetchUsdRates();
  return data.rates.TRY;
}
