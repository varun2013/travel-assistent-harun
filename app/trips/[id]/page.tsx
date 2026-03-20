"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  MapPin,
  CalendarDays,
  Users,
  Loader2,
  LogIn,
  AlertTriangle,
  Clock,
  Compass,
  RefreshCw,
  Utensils,
  Train,
  Calendar,
  Sparkles,
  Ban,
  X,
  Archive,
  CalendarClock,
  Pencil,
} from "lucide-react";
import { useItinerary, useItineraryDay } from "@/lib/hooks/useItinerary";
import { useSelectedTrip } from "@/contexts/SelectedTripContext";
import { authedFetch, AuthError, getAccessToken } from "@/lib/api/authedFetch";
import {
  formatTurkishDate,
  formatTime,
  toLocalISODate,
  tripDateRange,
} from "@/lib/dateUtils";
import type { ItineraryItem } from "@/lib/dateUtils";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type Trip = {
  id: string;
  destination: string;
  start_date: string;
  end_date: string;
  budget: number | null;
  travelers: number | null;
  preferences: string | null;
  itinerary: unknown;
  special_notes: string | null;
  created_at: string;
  status: string;
};

type PageState = "loading" | "no-auth" | "not-found" | "error" | "ready";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const ITEM_TYPE_ICON: Record<string, typeof MapPin> = {
  place: MapPin,
  event: Calendar,
  meal: Utensils,
  transit: Train,
};

/** Compute default selected day: today if in range, else start_date */
function computeDefaultDay(start: string, end: string): string {
  const today = toLocalISODate();
  if (today >= start && today <= end) return today;
  return start;
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function TripDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tripId = params.id as string;

  const { setSelectedTripId } = useSelectedTrip();
  const [pageState, setPageState] = useState<PageState>("loading");
  const [trip, setTrip] = useState<Trip | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Sync selectedTripId when viewing this detail page
  useEffect(() => {
    if (tripId) {
      setSelectedTripId(tripId);
    }
  }, [tripId, setSelectedTripId]);

  const fetchTrip = useCallback(async () => {
    // Check for token before making API call
    if (!getAccessToken()) {
      setPageState("no-auth");
      return;
    }

    try {
      const res = await authedFetch(`/api/trips?id=${tripId}`);
      const json = await res.json();

      if (res.status === 401 || json.error === "no_user" || json.error === "missing_auth") {
        setPageState("no-auth");
        return;
      }

      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? "Bir hata oluştu.");
        setPageState("error");
        return;
      }

      const trips = json.trips ?? [];
      if (trips.length === 0) {
        setPageState("not-found");
        return;
      }

      // Map API response (camelCase) back to component's Trip type (snake_case)
      const raw = trips[0];
      const t: Trip = {
        id: raw.id,
        destination: raw.destination,
        start_date: raw.startDate,
        end_date: raw.endDate,
        budget: raw.budget ? Number(raw.budget) : null,
        travelers: raw.travelers ? Number(raw.travelers) : null,
        preferences: raw.preferences || null,
        itinerary: raw.itinerary ?? null,
        special_notes: raw.specialNotes || null,
        created_at: raw.created_at ?? "",
        status: raw.status ?? "active",
      };

      setTrip(t);

      // Set selectedDay from URL query or compute default
      const dayParam = searchParams.get("day");
      if (dayParam && dayParam >= t.start_date && dayParam <= t.end_date) {
        setSelectedDay(dayParam);
      } else {
        setSelectedDay(computeDefaultDay(t.start_date, t.end_date));
      }

      setPageState("ready");
    } catch (err) {
      if (err instanceof AuthError) {
        setPageState("no-auth");
        return;
      }
      console.error("Trip fetch error:", err);
      setErrorMsg(err instanceof Error ? err.message : "Bağlantı hatası.");
      setPageState("error");
    }
  }, [tripId, searchParams]);

  useEffect(() => {
    fetchTrip();
  }, [fetchTrip]);

  // All items for the trip (for timeline dots)
  const {
    daysWithItems,
    loading: allItemsLoading,
    refetch: refetchAll,
  } = useItinerary(pageState === "ready" ? tripId : null);

  // Items for selected day only
  const {
    items: dayItems,
    loading: dayLoading,
    error: dayError,
    refetch: refetchDay,
  } = useItineraryDay(
    pageState === "ready" ? tripId : null,
    selectedDay
  );

  // Day selection handler — updates URL via replaceState
  const selectDay = useCallback(
    (day: string) => {
      setSelectedDay(day);
      const url = new URL(window.location.href);
      url.searchParams.set("day", day);
      window.history.replaceState(null, "", url.toString());
    },
    []
  );

  // AI plan generator handler
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const generatePlan = useCallback(async () => {
    if (!tripId) return;

    setGenerating(true);
    setGenError(null);
    try {
      const res = await authedFetch("/api/itinerary/generate", {
        method: "POST",
        body: JSON.stringify({ tripId }),
      });

      const json = await res.json();

      if (!res.ok || !json.ok) {
        const msg =
          json.error === "ai_timeout" ? "AI yanıt süresi aşıldı. Tekrar dene." :
          json.error === "rate_limit" ? "AI servisi yoğun, biraz sonra tekrar dene." :
          json.error === "openai_not_configured" ? "AI servisi yapılandırılmamış." :
          json.message ?? "Plan oluşturulamadı.";
        setGenError(msg);
        console.error("Generate plan failed:", json);
        return;
      }

      // Refetch both all-items (for timeline dots) and day items
      refetchAll();
      refetchDay();
    } catch (err) {
      console.error("Generate plan error:", err);
      setGenError("Bağlantı hatası. Tekrar dene.");
    } finally {
      setGenerating(false);
    }
  }, [tripId, refetchAll, refetchDay]);

  // Cancel plan handler
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const cancelTrip = useCallback(async () => {
    if (!tripId) return;
    setCancelling(true);
    try {
      const res = await authedFetch("/api/trips", {
        method: "PATCH",
        body: JSON.stringify({ tripId, action: "cancel" }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setShowCancelModal(false);
        // Update local trip state immediately
        setTrip((prev) => prev ? { ...prev, status: "cancelled" } : prev);
      }
    } catch (err) {
      console.error("Cancel trip error:", err);
    } finally {
      setCancelling(false);
    }
  }, [tripId]);

  // Archive plan handler
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const archiveTrip = useCallback(async () => {
    if (!tripId) return;
    setArchiving(true);
    try {
      const res = await authedFetch("/api/trips", {
        method: "PATCH",
        body: JSON.stringify({ tripId, action: "archive" }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setShowArchiveModal(false);
        setTrip((prev) => prev ? { ...prev, status: "archived" } : prev);
      }
    } catch (err) {
      console.error("Archive trip error:", err);
    } finally {
      setArchiving(false);
    }
  }, [tripId]);

  // Update dates handler
  const [showDatesModal, setShowDatesModal] = useState(false);
  const [updatingDates, setUpdatingDates] = useState(false);

  const updateDates = useCallback(async (startDate: string, endDate: string) => {
    if (!tripId) return;
    setUpdatingDates(true);
    try {
      const res = await authedFetch("/api/trips", {
        method: "PATCH",
        body: JSON.stringify({ tripId, action: "update_dates", startDate, endDate }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setShowDatesModal(false);
        setTrip((prev) => prev ? { ...prev, start_date: startDate, end_date: endDate } : prev);
        // Recompute selected day if it falls outside new range
        if (selectedDay && (selectedDay < startDate || selectedDay > endDate)) {
          selectDay(computeDefaultDay(startDate, endDate));
        }
        refetchAll();
        refetchDay();
      }
    } catch (err) {
      console.error("Update dates error:", err);
    } finally {
      setUpdatingDates(false);
    }
  }, [tripId, selectedDay, selectDay, refetchAll, refetchDay]);

  // Edit trip basic info handler
  const [showEditModal, setShowEditModal] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const saveBasicInfo = useCallback(async (fields: {
    destination: string;
    budget: number | null;
    travelers: number | null;
    preferences: string;
    specialNotes: string;
  }) => {
    if (!tripId) return;
    setSavingEdit(true);
    try {
      const res = await authedFetch("/api/trips", {
        method: "PATCH",
        body: JSON.stringify({
          tripId,
          action: "update_basic",
          destination: fields.destination || undefined,
          budget: fields.budget ?? undefined,
          travelers: fields.travelers ?? undefined,
          preferences: fields.preferences || undefined,
          specialNotes: fields.specialNotes || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setShowEditModal(false);
        setTrip((prev) => prev ? {
          ...prev,
          destination: fields.destination || prev.destination,
          budget: fields.budget,
          travelers: fields.travelers,
          preferences: fields.preferences || prev.preferences,
          special_notes: fields.specialNotes || prev.special_notes,
        } : prev);
      }
    } catch (err) {
      console.error("Update basic error:", err);
    } finally {
      setSavingEdit(false);
    }
  }, [tripId]);

  /* ---------------------------------------------------------------- */
  /*  Render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="max-w-3xl mx-auto px-4 py-10">
        {/* Back button */}
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 mb-6 transition-colors text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Geri
        </button>

        {/* Loading */}
        {pageState === "loading" && (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-4" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Plan yükleniyor...
            </p>
          </div>
        )}

        {/* No auth */}
        {pageState === "no-auth" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-4">
              <LogIn className="w-7 h-7 text-amber-600 dark:text-amber-400" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Giriş yapmalısın
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
              Plan detaylarını görmek için hesabınla giriş yap.
            </p>
            <button
              onClick={() => router.push("/login")}
              className="px-6 py-2.5 rounded-full bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition"
            >
              Giriş Yap
            </button>
          </div>
        )}

        {/* Not found */}
        {pageState === "not-found" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7 text-slate-400" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Plan bulunamadı
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
              Bu plan mevcut değil veya sana ait değil.
            </p>
            <button
              onClick={() => router.push("/trips")}
              className="px-6 py-2.5 rounded-full bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition"
            >
              Seyahatlerime Dön
            </button>
          </div>
        )}

        {/* Error */}
        {pageState === "error" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-500/10 flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7 text-red-500" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              {errorMsg ?? "Bir hata oluştu."}
            </h2>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-6 py-2.5 rounded-full bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition"
            >
              Yenile
            </button>
          </div>
        )}

        {/* Ready */}
        {pageState === "ready" && trip && selectedDay && (
          <div className="space-y-6">
            {/* Trip header */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-6 shadow-sm">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <MapPin className="w-6 h-6 text-amber-500" />
                {trip.destination}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-slate-400" />
                  {formatDate(trip.start_date)} – {formatDate(trip.end_date)}
                </span>
                {trip.travelers && (
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-500" />
                    {trip.travelers} kişi
                  </span>
                )}
                {trip.budget != null && trip.budget > 0 && (
                  <span className="font-medium">
                    {trip.budget.toLocaleString("tr-TR")} TL
                  </span>
                )}
              </div>

              {trip.special_notes && (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400 italic">
                  {trip.special_notes}
                </p>
              )}
            </div>

            {/* Day timeline */}
            <DayTimeline
              trip={trip}
              selectedDay={selectedDay}
              daysWithItems={daysWithItems}
              loading={allItemsLoading}
              onSelectDay={selectDay}
            />

            {/* Selected day items */}
            <SelectedDayView
              trip={trip}
              selectedDay={selectedDay}
              items={dayItems}
              loading={dayLoading}
              error={dayError}
              refetch={() => {
                refetchDay();
                refetchAll();
              }}
              generating={generating}
              genError={genError}
              onGenerate={generatePlan}
              router={router}
            />

            {/* Status banner for non-active trips */}
            {trip.status === "cancelled" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-5 text-center">
                <Ban className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  Bu plan iptal edildi.
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  Veriler korunmaktadir. Yeni plan olusturmak icin seyahat sayfasina don.
                </p>
              </div>
            )}
            {trip.status === "archived" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-5 text-center">
                <Archive className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  Bu plan arsivlendi.
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  Arsivlenen planlar aktif listende gorunmez. Veriler korunur.
                </p>
              </div>
            )}

            {/* Plan management section — active and archived trips */}
            {(trip.status === "active" || trip.status === "archived") && (
              <PlanManagementSection
                status={trip.status}
                onEditClick={() => setShowEditModal(true)}
                onCancelClick={() => setShowCancelModal(true)}
                onArchiveClick={() => setShowArchiveModal(true)}
                onUpdateDatesClick={() => setShowDatesModal(true)}
              />
            )}
          </div>
        )}
      </div>

      {/* Edit trip modal */}
      {showEditModal && trip && (
        <EditTripModal
          trip={trip}
          saving={savingEdit}
          onSave={saveBasicInfo}
          onClose={() => setShowEditModal(false)}
        />
      )}

      {/* Cancel confirmation modal */}
      {showCancelModal && (
        <CancelTripModal
          destination={trip?.destination ?? ""}
          cancelling={cancelling}
          onConfirm={cancelTrip}
          onClose={() => setShowCancelModal(false)}
        />
      )}

      {/* Archive confirmation modal */}
      {showArchiveModal && (
        <ArchiveTripModal
          destination={trip?.destination ?? ""}
          archiving={archiving}
          onConfirm={archiveTrip}
          onClose={() => setShowArchiveModal(false)}
        />
      )}

      {/* Update dates modal */}
      {showDatesModal && trip && (
        <UpdateDatesModal
          currentStart={trip.start_date}
          currentEnd={trip.end_date}
          saving={updatingDates}
          onSave={updateDates}
          onClose={() => setShowDatesModal(false)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Day Timeline                                                       */
/* ------------------------------------------------------------------ */

function DayTimeline({
  trip,
  selectedDay,
  daysWithItems,
  loading,
  onSelectDay,
}: {
  trip: Trip;
  selectedDay: string;
  daysWithItems: Set<string>;
  loading: boolean;
  onSelectDay: (day: string) => void;
}) {
  const days = tripDateRange(trip.start_date, trip.end_date);
  const today = toLocalISODate();

  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400">
        Gün Seçimi
      </h2>
      <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-thin">
        {days.map((day, idx) => {
          const isSelected = day === selectedDay;
          const hasItems = daysWithItems.has(day);
          const isToday = day === today;

          return (
            <button
              key={day}
              onClick={() => onSelectDay(day)}
              className={`
                relative flex flex-col items-center min-w-[4rem] px-3 py-2.5 rounded-xl border text-center transition-all shrink-0
                ${
                  isSelected
                    ? "border-amber-400 dark:border-amber-500 bg-amber-50 dark:bg-amber-500/10 shadow-[0_0_0_1px_rgba(251,191,36,0.3)] dark:shadow-[0_0_0_1px_rgba(251,191,36,0.2)]"
                    : "border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800/60"
                }
              `}
            >
              {/* Day number */}
              <span
                className={`text-xs font-bold ${
                  isSelected
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-slate-700 dark:text-slate-300"
                }`}
              >
                Gün {idx + 1}
              </span>

              {/* Short date */}
              <span
                className={`text-[10px] mt-0.5 ${
                  isSelected
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              >
                {formatTurkishDate(day).split(" ").slice(0, 2).join(" ")}
              </span>

              {/* Today indicator */}
              {isToday && (
                <span className="mt-1 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 leading-none">
                  Bugün
                </span>
              )}

              {/* Has items dot */}
              {!loading && hasItems && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 dark:bg-amber-500" />
              )}

              {/* No items subtle indicator (only when not loading and not selected) */}
              {!loading && !hasItems && !isSelected && (
                <span className="mt-1 text-[9px] text-slate-300 dark:text-slate-600 leading-none">
                  &mdash;
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Selected Day View                                                  */
/* ------------------------------------------------------------------ */

function SelectedDayView({
  trip,
  selectedDay,
  items,
  loading,
  error,
  refetch,
  generating,
  genError,
  onGenerate,
  router,
}: {
  trip: Trip;
  selectedDay: string;
  items: ItineraryItem[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
  generating: boolean;
  genError: string | null;
  onGenerate: () => void;
  router: ReturnType<typeof useRouter>;
}) {
  // Loading skeleton
  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-5 shadow-sm space-y-3">
        <div className="h-5 w-40 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
        <div className="space-y-2.5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="flex items-start gap-3">
              <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
                <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/50 dark:bg-red-500/5 p-6 text-center">
        <AlertTriangle className="w-6 h-6 text-red-400 mx-auto mb-3" />
        <p className="text-sm text-red-700 dark:text-red-300 mb-4">{error}</p>
        <button
          onClick={refetch}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-red-100 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-sm font-medium hover:bg-red-200 dark:hover:bg-red-500/20 transition"
        >
          <RefreshCw className="w-4 h-4" />
          Tekrar Dene
        </button>
      </div>
    );
  }

  // Compute day number
  const days = tripDateRange(trip.start_date, trip.end_date);
  const dayIdx = days.indexOf(selectedDay);
  const dayNum = dayIdx >= 0 ? dayIdx + 1 : 1;

  // Empty state for this day
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center">
          <Compass className="w-7 h-7 text-amber-600 dark:text-amber-400" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">
            Plan yok — keşfetmek ister misin?
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
            Bu gün için restoran, etkinlik ve gezi önerileri alabilirsin.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => router.push("/explore")}
            className="px-5 py-2.5 rounded-full bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition shadow-sm"
          >
            Keşfet
          </button>
          <button
            onClick={onGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 text-sm font-medium hover:bg-amber-50 dark:hover:bg-amber-500/10 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {generating ? "AI plan oluşturuluyor..." : "AI ile Plan Oluştur"}
          </button>
        </div>
        {genError && (
          <p className="text-xs text-red-500 dark:text-red-400 mt-2">{genError}</p>
        )}
      </div>
    );
  }

  // Has items — render selected day card
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-5 shadow-sm">
      {/* Day header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {trip.destination} – Gün {dayNum}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {formatTurkishDate(selectedDay)}
          </p>
        </div>
        <button
          onClick={refetch}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition"
          title="Yenile"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Items list */}
      <ul className="space-y-3">
        {items.map((item, idx) => (
          <ItineraryItemRow key={item.id} item={item} index={idx} />
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Plan Management Section                                            */
/* ------------------------------------------------------------------ */

function PlanManagementSection({
  status,
  onEditClick,
  onCancelClick,
  onArchiveClick,
  onUpdateDatesClick,
}: {
  status: string;
  onEditClick: () => void;
  onCancelClick: () => void;
  onArchiveClick: () => void;
  onUpdateDatesClick: () => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-4">
          Plan yonetimi
        </h3>

        <div className="space-y-3">
          {/* Edit trip info */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Plani duzenle
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  Destinasyon, butce, kisi sayisi ve tercihleri guncelle.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onEditClick}
              className="shrink-0 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Duzenle
            </button>
          </div>

          {/* Divider */}
          <div className="border-t border-slate-100 dark:border-slate-800" />

          {/* Update dates */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <CalendarClock className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Tarihleri guncelle
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  Baslangic ve bitis tarihlerini degistir.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUpdateDatesClick}
              className="shrink-0 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Guncelle
            </button>
          </div>

          {/* Archive + Cancel — only for active trips */}
          {status === "active" && (
            <>
              {/* Divider */}
              <div className="border-t border-slate-100 dark:border-slate-800" />

              {/* Archive */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Archive className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Plani arsivle
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Aktif listeden kaldir, veriler korunsun.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onArchiveClick}
                  className="shrink-0 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Arsivle
                </button>
              </div>

              {/* Divider */}
              <div className="border-t border-slate-100 dark:border-slate-800" />

              {/* Cancel — danger zone */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Ban className="w-4 h-4 text-red-400 dark:text-red-500/70 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-red-600 dark:text-red-400">
                      Plani iptal et
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      Plan tamamen iptal edilir. Geri alinamaz.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCancelClick}
                  className="shrink-0 px-4 py-2 rounded-lg border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm font-medium hover:bg-red-50 dark:hover:bg-red-500/5 transition-colors"
                >
                  Iptal et
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Edit Trip Modal                                                    */
/* ------------------------------------------------------------------ */

function EditTripModal({
  trip,
  saving,
  onSave,
  onClose,
}: {
  trip: Trip;
  saving: boolean;
  onSave: (fields: {
    destination: string;
    budget: number | null;
    travelers: number | null;
    preferences: string;
    specialNotes: string;
  }) => void;
  onClose: () => void;
}) {
  const [destination, setDestination] = useState(trip.destination);
  const [budget, setBudget] = useState(trip.budget?.toString() ?? "");
  const [travelers, setTravelers] = useState(trip.travelers?.toString() ?? "");
  const [preferences, setPreferences] = useState(trip.preferences ?? "");
  const [specialNotes, setSpecialNotes] = useState(trip.special_notes ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      destination: destination.trim(),
      budget: budget.trim() ? Number(budget) : null,
      travelers: travelers.trim() ? Number(travelers) : null,
      preferences: preferences.trim(),
      specialNotes: specialNotes.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200">
            Plani duzenle
          </h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
            <X className="w-5 h-5 text-slate-400" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Destination */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Destinasyon
            </label>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
              required
            />
          </div>

          {/* Budget */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Butce
            </label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="ornek: 5000"
              min="0"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          {/* Travelers */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kisi sayisi
            </label>
            <input
              type="number"
              value={travelers}
              onChange={(e) => setTravelers(e.target.value)}
              placeholder="ornek: 2"
              min="1"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          {/* Preferences */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tercihler
            </label>
            <input
              type="text"
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="ornek: kulturel, dogal, romantik"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          {/* Special notes */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ozel notlar
            </label>
            <textarea
              value={specialNotes}
              onChange={(e) => setSpecialNotes(e.target.value)}
              rows={3}
              placeholder="Ekstra bilgiler..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/50 resize-none"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            Vazgec
          </button>
          <button
            type="submit"
            onClick={handleSubmit}
            disabled={saving || !destination.trim()}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Cancel Trip Modal                                                  */
/* ------------------------------------------------------------------ */

function CancelTripModal({
  destination,
  cancelling,
  onConfirm,
  onClose,
}: {
  destination: string;
  cancelling: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-6">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4 text-slate-400" />
        </button>

        {/* Icon */}
        <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-500/10 flex items-center justify-center mb-4">
          <Ban className="w-6 h-6 text-red-500 dark:text-red-400" />
        </div>

        {/* Content */}
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
          Bu plani iptal etmek istiyor musun?
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          <span className="font-medium text-slate-700 dark:text-slate-300">{destination}</span> plani aktif seyahatlerinden kaldirilir. Gecmis veya iptal edilen planlarin arasinda daha sonra goruntulenebilir.
        </p>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={cancelling}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Vazgec
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={cancelling}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500 dark:bg-red-600 text-white text-sm font-semibold hover:bg-red-600 dark:hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cancelling && <Loader2 className="w-4 h-4 animate-spin" />}
            {cancelling ? "Iptal ediliyor..." : "Plani iptal et"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Archive Trip Modal                                                 */
/* ------------------------------------------------------------------ */

function ArchiveTripModal({
  destination,
  archiving,
  onConfirm,
  onClose,
}: {
  destination: string;
  archiving: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4 text-slate-400" />
        </button>

        <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
          <Archive className="w-6 h-6 text-slate-500 dark:text-slate-400" />
        </div>

        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
          Bu plani arsivlemek istiyor musun?
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          <span className="font-medium text-slate-700 dark:text-slate-300">{destination}</span> plani aktif seyahatlerinden kaldirilir. Arsivlenen planlar daha sonra goruntulenebilir.
        </p>

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={archiving}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Vazgec
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={archiving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 dark:bg-slate-600 text-white text-sm font-semibold hover:bg-slate-900 dark:hover:bg-slate-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {archiving && <Loader2 className="w-4 h-4 animate-spin" />}
            {archiving ? "Arsivleniyor..." : "Arsivle"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Update Dates Modal                                                 */
/* ------------------------------------------------------------------ */

function UpdateDatesModal({
  currentStart,
  currentEnd,
  saving,
  onSave,
  onClose,
}: {
  currentStart: string;
  currentEnd: string;
  saving: boolean;
  onSave: (startDate: string, endDate: string) => void;
  onClose: () => void;
}) {
  const [startDate, setStartDate] = useState(currentStart);
  const [endDate, setEndDate] = useState(currentEnd);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSave = () => {
    if (endDate < startDate) {
      setValidationError("Bitis tarihi baslangictan once olamaz.");
      return;
    }
    setValidationError(null);
    onSave(startDate, endDate);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4 text-slate-400" />
        </button>

        <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center mb-4">
          <CalendarClock className="w-6 h-6 text-amber-600 dark:text-amber-400" />
        </div>

        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-4">
          Tarihleri guncelle
        </h2>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Baslangic tarihi
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Bitis tarihi
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            />
          </div>
          {validationError && (
            <p className="text-xs text-red-500">{validationError}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Vazgec
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || (startDate === currentStart && endDate === currentEnd)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Itinerary Item Row                                                 */
/* ------------------------------------------------------------------ */

function ItineraryItemRow({
  item,
  index,
}: {
  item: ItineraryItem;
  index: number;
}) {
  const IconComponent = ITEM_TYPE_ICON[item.item_type] ?? MapPin;
  const hasTime = item.start_time != null;

  return (
    <li className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
      {/* Number badge */}
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-500/15 text-[10px] font-bold text-amber-700 dark:text-amber-300">
        {index + 1}
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <IconComponent className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="font-medium">{item.title}</span>
        </div>

        {/* Time + location row */}
        {(hasTime || item.location_name) && (
          <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
            {hasTime && (
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatTime(item.start_time!)}
                {item.end_time && ` – ${formatTime(item.end_time)}`}
              </span>
            )}
            {item.location_name && (
              <span className="flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3" />
                {item.location_name}
              </span>
            )}
          </div>
        )}

        {/* Notes */}
        {item.notes && (
          <p className="mt-1 text-xs text-slate-400 italic">{item.notes}</p>
        )}
      </div>
    </li>
  );
}
