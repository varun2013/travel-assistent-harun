"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  CalendarDays,
  Users,
  ChevronRight,
  LogIn,
  Plus,
  Bookmark,
  Heart,
} from "lucide-react";
import { supabase, isWrongConfig } from "@/lib/supabaseClient";
import { getUsdTryRate } from "@/lib/fx";
import { PrimaryButton } from "@/components/primary-button";
import TripWeather from "@/components/TripWeather";
import { GoogleMap, LoadScript } from "@react-google-maps/api";
import { useSelectedTrip } from "@/contexts/SelectedTripContext";
import { toLocalISODate, computeDefaultTripId } from "@/lib/dateUtils";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type Trip = {
  id: string;
  user_id: string;
  destination: string;
  start_date: string;
  end_date: string;
  budget: number | null;
  travelers: number | null;
  preferences: string | null;
  itinerary: unknown;
  special_notes: string | null;
  created_at: string;
  destination_lat: number | null;
  destination_lng: number | null;
};

type PageState = "loading" | "no-auth" | "wrong-config" | "error" | "ready";

const hasMapKey = !!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

const MAP_CONTAINER_STYLE = { width: "100%", height: "220px" };
const DEFAULT_CENTER = { lat: 39.9334, lng: 32.8597 }; // Türkiye

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function dateRange(start: string, end: string): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}

/** Deduplicate trips by id — keeps the first occurrence. */
function dedupeTrips(trips: Trip[]): Trip[] {
  const seen = new Set<string>();
  return trips.filter((t) => {
    if (seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

/* ------------------------------------------------------------------ */
/*  Skeleton Card                                                      */
/* ------------------------------------------------------------------ */

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-5 animate-pulse">
      <div className="h-5 w-40 bg-slate-200 dark:bg-slate-700 rounded mb-3" />
      <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded mb-2" />
      <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded mb-4" />
      <div className="flex gap-4">
        <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
        <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Trip Card                                                          */
/* ------------------------------------------------------------------ */

type Badge = "active" | "upcoming" | "past";

const BADGE_CONFIG: Record<Badge, { label: string; bg: string; text: string }> = {
  active: { label: "Devam ediyor", bg: "bg-emerald-100 dark:bg-emerald-500/15", text: "text-emerald-700 dark:text-emerald-400" },
  upcoming: { label: "Yaklaşıyor", bg: "bg-sky-100 dark:bg-sky-500/15", text: "text-sky-700 dark:text-sky-400" },
  past: { label: "Geçmiş", bg: "bg-slate-200 dark:bg-slate-600/20", text: "text-slate-500 dark:text-slate-400" },
};

function TripCard({
  trip,
  tryRate,
  badge,
  isSelected,
  isSaved,
  isLiked,
  onToggleSave,
  onToggleLike,
  onClick,
}: {
  trip: Trip;
  tryRate: number | null;
  badge?: Badge;
  isSelected?: boolean;
  isSaved?: boolean;
  isLiked?: boolean;
  onToggleSave?: () => void;
  onToggleLike?: () => void;
  onClick: () => void;
}) {
  const budgetDisplay = (() => {
    if (!trip.budget) return null;
    if (tryRate) {
      const tryAmount = Math.round(trip.budget * tryRate);
      const tryFormatted = tryAmount.toLocaleString("tr-TR");
      const usdFormatted = trip.budget.toLocaleString("tr-TR");
      return { primary: `₺${tryFormatted}`, secondary: `(~$${usdFormatted})` };
    }
    return { primary: `$${trip.budget.toLocaleString("en-US")}`, secondary: null };
  })();

  const prefSnippet =
    trip.preferences && trip.preferences.length > 80
      ? trip.preferences.slice(0, 80) + "…"
      : trip.preferences;

  return (
    <div
      className={[
        "group relative w-full text-left rounded-xl border p-5 pr-10 shadow-sm hover:shadow-md transition-all",
        isSelected
          ? "border-amber-400 dark:border-amber-500/60 ring-1 ring-amber-300/50 dark:ring-amber-500/30 bg-amber-50/40 dark:bg-amber-500/5"
          : "border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-amber-300 dark:hover:border-amber-500/50",
      ].join(" ")}
    >
      {/* Action icons — top right (bookmark + heart side by side) */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5">
        {onToggleSave && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleSave(); }}
            className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors"
            title={isSaved ? "Kaydi kaldir" : "Kaydet"}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? "text-amber-500 fill-amber-500" : "text-slate-400 dark:text-slate-500"}`} />
          </button>
        )}
        {onToggleLike && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleLike(); }}
            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
            title={isLiked ? "Begeniyi kaldir" : "Begen"}
          >
            <Heart className={`w-4 h-4 ${isLiked ? "text-rose-500 fill-rose-500" : "text-slate-400 dark:text-slate-500"}`} />
          </button>
        )}
      </div>

      {/* Chevron — absolute bottom-right, never overlaps icons */}
      <ChevronRight className="absolute right-3 bottom-4 w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-amber-500 transition-colors pointer-events-none" />

      <button
        type="button"
        onClick={onClick}
        className="w-full text-left"
      >
        <div className="min-w-0">
          {/* Destination */}
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate pr-12 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
            <MapPin className="inline w-4 h-4 mr-1 -mt-0.5 text-amber-500" />
            {trip.destination}
            {badge && (
              <span className={`ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${BADGE_CONFIG[badge].bg} ${BADGE_CONFIG[badge].text}`}>
                {BADGE_CONFIG[badge].label}
              </span>
            )}
          </h3>

          {/* Dates */}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <CalendarDays className="w-3.5 h-3.5" />
            {dateRange(trip.start_date, trip.end_date)}
          </p>

          {/* Meta row */}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            {trip.travelers && (
              <span className="flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-sky-500" />
                {trip.travelers} kişi
              </span>
            )}
            {budgetDisplay && (
              <span className="flex items-center gap-1">
                <span className="font-medium">{budgetDisplay.primary}</span>
                {budgetDisplay.secondary && (
                  <span className="text-slate-400 dark:text-slate-500">
                    {budgetDisplay.secondary}
                  </span>
                )}
              </span>
            )}
          </div>

          {/* Preferences snippet */}
          {prefSnippet && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
              {prefSnippet}
            </p>
          )}

          {/* Weather */}
          <TripWeather
            lat={trip.destination_lat}
            lon={trip.destination_lng}
            variant="compact"
          />
        </div>
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section                                                            */
/* ------------------------------------------------------------------ */

function TripSection({
  title,
  trips,
  tryRate,
  badge,
  selectedTripId,
  savedIds,
  likedIds,
  onTripClick,
  onToggleSave,
  onToggleLike,
}: {
  title: string;
  trips: Trip[];
  tryRate: number | null;
  badge?: Badge;
  selectedTripId?: string | null;
  savedIds?: Set<string>;
  likedIds?: Set<string>;
  onTripClick: (id: string) => void;
  onToggleSave?: (id: string) => void;
  onToggleLike?: (id: string) => void;
}) {
  if (trips.length === 0) return null;
  return (
    <section>
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50 mb-3">
        {title}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {trips.map((t) => (
          <TripCard
            key={t.id}
            trip={t}
            tryRate={tryRate}
            badge={badge}
            isSelected={selectedTripId === t.id}
            isSaved={savedIds?.has(t.id)}
            isLiked={likedIds?.has(t.id)}
            onToggleSave={onToggleSave ? () => onToggleSave(t.id) : undefined}
            onToggleLike={onToggleLike ? () => onToggleLike(t.id) : undefined}
            onClick={() => onTripClick(t.id)}
          />
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Trip Map — imperative markers with useRef cleanup                  */
/* ------------------------------------------------------------------ */

function TripMap({ trips }: { trips: Trip[] }) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);

  const tripsWithCoords = trips.filter(
    (t) => t.destination_lat != null && t.destination_lng != null
  );

  // Sync markers: remove old ones, add new ones — safe for StrictMode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // 1) Remove ALL existing markers from the map
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    // 2) Add one marker per unique trip
    const seen = new Set<string>();
    tripsWithCoords.forEach((trip) => {
      if (seen.has(trip.id)) return; // guard against duplicate IDs
      seen.add(trip.id);

      const marker = new google.maps.Marker({
        position: {
          lat: trip.destination_lat!,
          lng: trip.destination_lng!,
        },
        map,
        title: trip.destination,
      });
      markersRef.current.push(marker);
    });

    console.log(
      "[TripMap] markers synced — trips:", tripsWithCoords.length,
      "markers:", markersRef.current.length
    );

    // 3) Fit bounds if multiple markers
    if (markersRef.current.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      markersRef.current.forEach((m) => {
        const pos = m.getPosition();
        if (pos) bounds.extend(pos);
      });
      map.fitBounds(bounds, 40);
    } else if (markersRef.current.length === 1) {
      const pos = markersRef.current[0].getPosition();
      if (pos) {
        map.setCenter(pos);
        map.setZoom(10);
      }
    }

    // Cleanup: remove markers when effect re-runs or component unmounts
    return () => {
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
    };
  }, [tripsWithCoords]);

  if (tripsWithCoords.length === 0) return null;

  const center =
    tripsWithCoords.length > 0
      ? {
          lat: tripsWithCoords[0].destination_lat!,
          lng: tripsWithCoords[0].destination_lng!,
        }
      : DEFAULT_CENTER;

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">
      <GoogleMap
        mapContainerStyle={MAP_CONTAINER_STYLE}
        center={center}
        zoom={10}
        onLoad={(map) => {
          mapRef.current = map;
        }}
        options={{
          disableDefaultUI: true,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function TripsPage() {
  const router = useRouter();
  const { selectedTripId, setSelectedTripId } = useSelectedTrip();
  const [pageState, setPageState] = useState<PageState>("loading");
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tryRate, setTryRate] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mapsError, setMapsError] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  // Fetch saved trip IDs
  const fetchSavedIds = useCallback(async () => {
    if (!supabase) return;
    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    try {
      const res = await fetch("/api/saved/trips", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.ok && data.saves) {
        const ids = new Set<string>(
          data.saves
            .map((s: { trip?: { id?: string } }) => s.trip?.id)
            .filter((id: string | undefined): id is string => id != null)
        );
        setSavedIds(ids);
      }
    } catch {
      // non-critical
    }
  }, []);

  // Fetch liked trip IDs
  const fetchLikedIds = useCallback(async () => {
    if (!supabase) return;
    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    try {
      const res = await fetch("/api/liked/trips", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.ok && data.likes) {
        const ids = new Set<string>(
          data.likes
            .map((l: { trip?: { id?: string } }) => l.trip?.id)
            .filter((id: string | undefined): id is string => id != null)
        );
        setLikedIds(ids);
      }
    } catch {
      // non-critical
    }
  }, []);

  const toggleSave = useCallback(async (tripId: string) => {
    if (!supabase) return;
    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    const wasSaved = savedIds.has(tripId);

    // Optimistic update
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (wasSaved) next.delete(tripId); else next.add(tripId);
      return next;
    });

    try {
      if (wasSaved) {
        await fetch(`/api/saved/trips?trip_id=${tripId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        await fetch("/api/saved/trips", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ trip_id: String(tripId) }),
        });
      }
    } catch {
      // Revert on error
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.add(tripId); else next.delete(tripId);
        return next;
      });
    }
  }, [savedIds]);

  const toggleLike = useCallback(async (tripId: string) => {
    if (!supabase) return;
    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    const wasLiked = likedIds.has(tripId);

    // Optimistic update
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(tripId); else next.add(tripId);
      return next;
    });

    try {
      if (wasLiked) {
        await fetch(`/api/liked/trips?trip_id=${tripId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        await fetch("/api/liked/trips", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ trip_id: String(tripId) }),
        });
      }
    } catch {
      // Revert on error
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(tripId); else next.delete(tripId);
        return next;
      });
    }
  }, [likedIds]);

  const fetchTrips = useCallback(async (signal?: { cancelled: boolean }) => {
    if (isWrongConfig) {
      setErrorMsg("Yanlış Supabase URL yapılandırması. Lütfen yöneticiyle iletişime geçin.");
      setPageState("wrong-config");
      return;
    }

    if (!supabase) {
      setPageState("no-auth");
      return;
    }

    // 1) Auth check
    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (signal?.cancelled) return;

    if (userError || !userData.user) {
      setPageState("no-auth");
      return;
    }

    // 2) Fetch trips (active only)
    const { data, error } = await supabase
      .from("trips")
      .select("*")
      .eq("user_id", userData.user.id)
      .eq("status", "active")
      .order("start_date", { ascending: false });

    if (signal?.cancelled) return;

    if (error) {
      console.error("Trips fetch error:", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      let msg = "Seyahatler yüklenirken bir hata oluştu.";
      if (error.code === "42501" || error.message?.includes("row-level security")) {
        msg = "Veritabanı izin hatası (RLS). Lütfen yöneticiyle iletişime geçin.";
      } else if (error.code === "42P01") {
        msg = "trips tablosu bulunamadı. Veritabanı kurulumunu kontrol edin.";
      } else if (error.code === "PGRST205" || error.message?.includes("schema cache")) {
        msg = "Veritabanı şema önbelleği güncel değil. Migration çalıştırıp NOTIFY pgrst, 'reload schema' yapın.";
      } else if (error.code === "PGRST301" || error.message?.includes("JWT")) {
        msg = "Oturum süresi dolmuş. Lütfen tekrar giriş yapın.";
      }

      if (process.env.NODE_ENV === "development") {
        msg += ` [${error.code}: ${error.message}]`;
      }

      setErrorMsg(msg);
      setPageState("error");
      return;
    }

    // Deduplicate by id to prevent any duplicate rows
    const rows = dedupeTrips((data ?? []) as Trip[]);

    console.log("[TripsPage] trips.length:", rows.length, "ids:", rows.map((t) => t.id));

    setTrips(rows);
    setPageState("ready");

    // 3) FX rate — only if there's at least one trip with a budget
    const hasBudget = rows.some((t) => t.budget && t.budget > 0);
    if (hasBudget) {
      try {
        const rate = await getUsdTryRate();
        if (!signal?.cancelled) setTryRate(rate);
      } catch {
        // non-critical — budget will just show USD
      }
    }
  }, []);

  // StrictMode-safe: cancel stale fetch when effect re-runs
  useEffect(() => {
    const signal = { cancelled: false };
    fetchTrips(signal);
    fetchSavedIds();
    fetchLikedIds();
    return () => {
      signal.cancelled = true;
    };
  }, [fetchTrips, fetchSavedIds, fetchLikedIds]);

  // ---- Segment trips using date-only comparison ----
  const todayStr = toLocalISODate();

  // ACTIVE: start_date <= today <= end_date, sorted by start_date ASC
  const activeTrips = trips
    .filter((t) => t.start_date <= todayStr && t.end_date >= todayStr)
    .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0));

  // UPCOMING: start_date > today, sorted by start_date ASC (nearest first)
  const upcomingTrips = trips
    .filter((t) => t.start_date > todayStr)
    .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0));

  // PAST: end_date < today, sorted by end_date DESC (most recent first)
  const pastTrips = trips
    .filter((t) => t.end_date < todayStr)
    .sort((a, b) => (b.end_date < a.end_date ? -1 : b.end_date > a.end_date ? 1 : 0));

  // Set default selected trip when trips first load (if none selected or stale)
  useEffect(() => {
    if (trips.length === 0) return;
    const validIds = new Set(trips.map((t) => t.id));
    if (selectedTripId && validIds.has(selectedTripId)) return; // already valid
    const defaultId = computeDefaultTripId(trips);
    if (defaultId) setSelectedTripId(defaultId);
  }, [trips, selectedTripId, setSelectedTripId]);

  const goToTrip = (id: string) => {
    setSelectedTripId(id);
    router.push(`/trips/${id}`);
  };

  /* ---------------------------------------------------------------- */
  /*  Render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="max-w-3xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            Seyahatlerim
          </h1>
          {pageState === "ready" && trips.length > 0 && (
            <PrimaryButton
              onClick={() => router.push("/new-trip")}
              className="text-xs px-4 py-2"
            >
              <Plus className="w-4 h-4 mr-1 inline -mt-0.5" />
              Yeni Plan
            </PrimaryButton>
          )}
        </div>

        {/* Loading */}
        {pageState === "loading" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )}

        {/* No Auth */}
        {pageState === "no-auth" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-4">
              <LogIn className="w-7 h-7 text-amber-600 dark:text-amber-400" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Seyahatlerini görmek için giriş yapmalısın
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
              Hesabınla giriş yaparak planlanan ve geçmiş seyahatlerini
              görüntüleyebilirsin.
            </p>
            <PrimaryButton onClick={() => router.push("/login")}>
              Giriş Yap
            </PrimaryButton>
          </div>
        )}

        {/* Wrong Config */}
        {pageState === "wrong-config" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-500/10 flex items-center justify-center mb-4">
              <span className="text-2xl">🔧</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Yanlış Supabase URL yapılandırması
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-2 max-w-md">
              Uygulama yanlış bir Supabase projesine bağlanmaya çalışıyor.
              Bolt &ldquo;Environment Variables&rdquo; panelinden <code className="text-xs bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">NEXT_PUBLIC_SUPABASE_URL</code> değerini kontrol edin.
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Beklenen host: <code>gqarkjkv…supabase.co</code>
            </p>
          </div>
        )}

        {/* Error */}
        {pageState === "error" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-500/10 flex items-center justify-center mb-4">
              <span className="text-2xl">⚠️</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              {errorMsg ?? "Bir hata oluştu."}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Lütfen sayfayı yenileyerek tekrar dene.
            </p>
            <PrimaryButton onClick={() => window.location.reload()}>
              Yenile
            </PrimaryButton>
          </div>
        )}

        {/* Ready — no trips (empty state) */}
        {pageState === "ready" && trips.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <span className="text-5xl mb-4">🌍</span>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Henüz planın yok
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
              İlk planını oluştur ve hava durumunu, bütçeni ve rotanı burada gör.
            </p>
            <PrimaryButton onClick={() => router.push("/new-trip")}>
              <Plus className="w-4 h-4 mr-1 inline -mt-0.5" />
              Yeni Plan Oluştur
            </PrimaryButton>
          </div>
        )}

        {/* Ready — has trips */}
        {pageState === "ready" && trips.length > 0 && (
          <div className="space-y-8">
            {/* Map with markers */}
            {hasMapKey && !mapsError && (
              <LoadScript
                googleMapsApiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!}
                onError={() => setMapsError(true)}
              >
                <TripMap trips={trips} />
              </LoadScript>
            )}

            <TripSection
              title="Devam Eden Seyahatin"
              trips={activeTrips}
              tryRate={tryRate}
              badge="active"
              selectedTripId={selectedTripId}
              savedIds={savedIds}
              likedIds={likedIds}
              onTripClick={goToTrip}
              onToggleSave={toggleSave}
              onToggleLike={toggleLike}
            />
            <TripSection
              title="Yaklaşan Seyahatlerin"
              trips={upcomingTrips}
              tryRate={tryRate}
              badge="upcoming"
              selectedTripId={selectedTripId}
              savedIds={savedIds}
              likedIds={likedIds}
              onTripClick={goToTrip}
              onToggleSave={toggleSave}
              onToggleLike={toggleLike}
            />
            <TripSection
              title="Geçmiş Seyahatlerin"
              trips={pastTrips}
              tryRate={tryRate}
              badge="past"
              selectedTripId={selectedTripId}
              savedIds={savedIds}
              likedIds={likedIds}
              onTripClick={goToTrip}
              onToggleSave={toggleSave}
              onToggleLike={toggleLike}
            />
          </div>
        )}
      </div>
    </div>
  );
}
