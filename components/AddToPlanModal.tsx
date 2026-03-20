"use client";

import {
  useState,
  useEffect,
  useCallback,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  X,
  MapPin,
  CalendarDays,
  Loader2,
  AlertTriangle,
  Check,
  ChevronDown,
} from "lucide-react";
import { authedFetch, AuthError } from "@/lib/api/authedFetch";
import { useSelectedTrip } from "@/contexts/SelectedTripContext";
import {
  toLocalISODate,
  tripDateRange,
  formatTurkishDate,
  computeDefaultTripId,
  citiesMatch,
} from "@/lib/dateUtils";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

/** The payload the caller passes when opening the modal. */
export type AddToPlanItem = {
  title: string;
  city: string;
  item_type: "place" | "event" | "meal" | "transit";
  location_name?: string | null;
  source: string; // "saved" | "liked" | "explore"
};

type TripOption = {
  id: string;
  destination: string;
  startDate: string;
  endDate: string;
};

type ModalResult = "success" | "duplicate" | "city_mismatch" | "error";

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function AddToPlanModal({
  item,
  onClose,
}: {
  item: AddToPlanItem;
  onClose: () => void;
}) {
  /* ── Trips list ─────────────────────────────────────────────── */
  const { selectedTripId } = useSelectedTrip();
  const [trips, setTrips] = useState<TripOption[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [chosenTripId, setChosenTripId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authedFetch("/api/trips");
        const json = await res.json();
        if (cancelled || !json.ok) return;

        const mapped: TripOption[] = (json.trips ?? []).map(
          (t: Record<string, unknown>) => ({
            id: t.id as string,
            destination: t.destination as string,
            startDate: t.startDate as string,
            endDate: t.endDate as string,
          })
        );
        setTrips(mapped);

        // Pick default
        const asTripLike = mapped.map((t) => ({
          id: t.id,
          start_date: t.startDate,
          end_date: t.endDate,
        }));
        const defaultId =
          selectedTripId && mapped.some((t) => t.id === selectedTripId)
            ? selectedTripId
            : computeDefaultTripId(asTripLike);
        setChosenTripId(defaultId);
      } catch {
        // silent — modal will show "no trips"
      } finally {
        if (!cancelled) setLoadingTrips(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedTripId]);

  const chosenTrip = trips.find((t) => t.id === chosenTripId) ?? null;

  /* ── Day selection ──────────────────────────────────────────── */
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Reset day when trip changes
  useEffect(() => {
    if (!chosenTrip) {
      setSelectedDay(null);
      return;
    }
    const today = toLocalISODate();
    if (today >= chosenTrip.startDate && today <= chosenTrip.endDate) {
      setSelectedDay(today);
    } else {
      setSelectedDay(chosenTrip.startDate);
    }
  }, [chosenTrip]);

  const dayOptions = chosenTrip
    ? tripDateRange(chosenTrip.startDate, chosenTrip.endDate)
    : [];

  /* ── Time inputs ────────────────────────────────────────────── */
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const timeError =
    startTime && endTime && startTime > endTime
      ? "Başlangıç saati bitiş saatinden sonra olamaz."
      : null;

  /* ── City match ─────────────────────────────────────────────── */
  const cityOk = chosenTrip
    ? citiesMatch(item.city, chosenTrip.destination)
    : false;

  /* ── Submit ─────────────────────────────────────────────────── */
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ModalResult | null>(null);

  const canSubmit =
    chosenTripId &&
    selectedDay &&
    cityOk &&
    !timeError &&
    !submitting &&
    !result;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setResult(null);

    try {
      const res = await authedFetch("/api/itinerary", {
        method: "POST",
        body: JSON.stringify({
          trip_id: chosenTripId,
          day_date: selectedDay,
          start_time: startTime || null,
          end_time: endTime || null,
          item_type: item.item_type,
          title: item.title,
          location_name: item.location_name ?? null,
          city: item.city,
          source: item.source,
          notes: null,
        }),
      });

      const json = await res.json();

      if (json.error === "city_mismatch") {
        setResult("city_mismatch");
      } else if (json.duplicate) {
        setResult("duplicate");
      } else if (json.ok) {
        setResult("success");
      } else {
        setResult("error");
      }
    } catch (err) {
      if (err instanceof AuthError) {
        setResult("error");
      } else {
        setResult("error");
      }
    } finally {
      setSubmitting(false);
    }
  }, [canSubmit, chosenTripId, selectedDay, startTime, endTime, item]);

  /* ── Render ─────────────────────────────────────────────────── */
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Planına Ekle
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Seçili planına ve seçtiğin güne ekleyeceğiz.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Item preview */}
          <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2.5">
            <MapPin className="w-4 h-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium truncate">{item.title}</p>
              <p className="text-xs text-slate-400">{item.city}</p>
            </div>
          </div>

          {/* Trip loading */}
          {loadingTrips && (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-5 h-5 text-amber-500 animate-spin" />
            </div>
          )}

          {/* No trips */}
          {!loadingTrips && trips.length === 0 && (
            <p className="text-sm text-slate-500 text-center py-4">
              Henüz bir seyahat planın yok.
            </p>
          )}

          {/* Trip selector + day + time */}
          {!loadingTrips && trips.length > 0 && (
            <>
              {/* (a) Plan Seçimi */}
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Plan Seçimi
                </label>
                <div className="relative">
                  <select
                    value={chosenTripId ?? ""}
                    onChange={(e) => setChosenTripId(e.target.value || null)}
                    className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 pr-8 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                  >
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.destination} ({t.startDate} – {t.endDate})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* (b) City match indicator */}
              {chosenTrip && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs ${
                    cityOk
                      ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400"
                  }`}
                >
                  <span className="font-medium">
                    Bu öğe: {item.city}
                  </span>
                  <span className="mx-1.5">•</span>
                  <span className="font-medium">
                    Plan: {chosenTrip.destination}
                  </span>
                  {!cityOk && (
                    <p className="mt-1">
                      Aynı şehirde olmalı. Bu şehir için yeni plan oluşturmak
                      istersen{" "}
                      <a
                        href="/new-trip"
                        className="underline font-medium hover:text-red-900 dark:hover:text-red-300"
                      >
                        buraya tıkla
                      </a>
                      .
                    </p>
                  )}
                </div>
              )}

              {/* (c) Day picker */}
              {chosenTrip && cityOk && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Gün Seçimi
                  </label>
                  <div className="relative">
                    <select
                      value={selectedDay ?? ""}
                      onChange={(e) => setSelectedDay(e.target.value)}
                      className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 pr-8 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                    >
                      {dayOptions.map((d, i) => (
                        <option key={d} value={d}>
                          Gün {i + 1} — {formatTurkishDate(d)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              )}

              {/* (d) Time (optional) */}
              {chosenTrip && cityOk && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Saat (opsiyonel)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                      placeholder="Başlangıç"
                    />
                    <span className="self-center text-xs text-slate-400">–</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                      placeholder="Bitiş"
                    />
                  </div>
                  {timeError && (
                    <p className="mt-1 text-xs text-red-500">{timeError}</p>
                  )}
                </div>
              )}
            </>
          )}

          {/* Result messages */}
          {result === "success" && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
              <Check className="w-4 h-4" />
              Planına eklendi!
            </div>
          )}
          {result === "duplicate" && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2.5 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4" />
              Zaten ekli — bu öğe seçili gün ve planda mevcut.
            </div>
          )}
          {result === "city_mismatch" && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-sm text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4" />
              Şehir uyuşmuyor — farklı şehirdeki plana eklenemez.
            </div>
          )}
          {result === "error" && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-sm text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4" />
              Bir hata oluştu — tekrar dene.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            {result === "success" ? "Kapat" : "İptal"}
          </button>
          {result !== "success" && (
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-400 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Ekle
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
