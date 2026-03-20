/* ------------------------------------------------------------------ */
/*  Itinerary Types                                                    */
/* ------------------------------------------------------------------ */

export type ItineraryItem = {
  id: string;
  trip_id: string;
  user_id: string;
  day_date: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM or HH:MM:SS
  end_time: string | null;
  item_type: "place" | "event" | "meal" | "transit";
  title: string;
  location_name: string | null;
  location_lat: number | null;
  location_lng: number | null;
  source: string;
  notes: string | null;
  created_at: string;
};

export type GroupedDay = {
  day: string; // YYYY-MM-DD
  items: ItineraryItem[];
};

/* ------------------------------------------------------------------ */
/*  Date Helpers                                                       */
/* ------------------------------------------------------------------ */

/** Returns a Date as YYYY-MM-DD string in local timezone */
export function toLocalISODate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse YYYY-MM-DD → Date at midnight local time (avoids timezone drift) */
export function parseLocalDate(s: string): Date {
  const [y, mo, d] = s.split("-").map(Number);
  return new Date(y, (mo ?? 1) - 1, d ?? 1);
}

/** Compare two YYYY-MM-DD strings lexicographically (-1, 0, 1) */
export function compareDateStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

const TR_MONTHS = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

const TR_DAYS = [
  "Pazar", "Pazartesi", "Salı", "Çarşamba",
  "Perşembe", "Cuma", "Cumartesi",
];

/** "2025-03-15" → "15 Mart Cumartesi" */
export function formatTurkishDate(dayISO: string): string {
  const d = parseLocalDate(dayISO);
  const dayNum = d.getDate();
  const month = TR_MONTHS[d.getMonth()];
  const weekday = TR_DAYS[d.getDay()];
  return `${dayNum} ${month} ${weekday}`;
}

/** Format time "14:30:00" or "14:30" → "14:30" */
export function formatTime(t: string): string {
  return t.slice(0, 5);
}

/** Compute all YYYY-MM-DD strings between start and end inclusive */
export function tripDateRange(start: string, end: string): string[] {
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
/*  City matching (Turkish-locale safe)                                */
/* ------------------------------------------------------------------ */

/** Normalize a city string for comparison: trim, lowercase TR, strip common suffixes */
export function normalizeCity(raw: string): string {
  let s = raw.trim().toLocaleLowerCase("tr-TR");
  s = s.replace(/\s*(ili|province|city|,\s*t[rü]rkiye|,\s*turkey|,\s*tr)\s*$/i, "");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/** Check if two city strings match (exact after normalization, or one contains the other) */
export function citiesMatch(a: string, b: string): boolean {
  const na = normalizeCity(a);
  const nb = normalizeCity(b);
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return false;
}

type TripLike = { id: string; start_date: string; end_date: string };

/**
 * Deterministic default trip selection:
 *  1. Active trip (today in range) → earliest start_date
 *  2. Nearest upcoming trip → smallest start_date > today
 *  3. Most recent past trip → largest end_date < today
 */
export function computeDefaultTripId(trips: TripLike[]): string | null {
  if (trips.length === 0) return null;

  const today = toLocalISODate();

  // 1. Active: start_date <= today <= end_date
  const active = trips
    .filter((t) => t.start_date <= today && t.end_date >= today)
    .sort((a, b) => compareDateStrings(a.start_date, b.start_date));
  if (active.length > 0) return active[0].id;

  // 2. Upcoming: start_date > today, nearest first
  const upcoming = trips
    .filter((t) => t.start_date > today)
    .sort((a, b) => compareDateStrings(a.start_date, b.start_date));
  if (upcoming.length > 0) return upcoming[0].id;

  // 3. Past: end_date < today, most recent first
  const past = trips
    .filter((t) => t.end_date < today)
    .sort((a, b) => compareDateStrings(b.end_date, a.end_date));
  if (past.length > 0) return past[0].id;

  return trips[0].id;
}
