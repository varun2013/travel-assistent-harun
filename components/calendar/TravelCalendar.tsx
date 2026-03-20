"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Sparkles, MapPin, ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useSelectedTrip } from "@/contexts/SelectedTripContext";

type CalendarFilterMode = "selected" | "all";
const FILTER_LS_KEY = "pathory_calendar_filter";

type DayPlan = {
  id: string;
  title: string;
  city: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toYMD(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseYMD(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

// startDate..endDate aralığındaki her güne planı map'ler
function buildPlanIndex(plans: DayPlan[]) {
  const idx = new Map<string, DayPlan[]>();
  for (const p of plans) {
    const start = parseYMD(p.startDate);
    const end = parseYMD(p.endDate);
    const cur = new Date(start);
    while (cur <= end) {
      const key = toYMD(cur);
      const arr = idx.get(key) ?? [];
      arr.push(p);
      idx.set(key, arr);
      cur.setDate(cur.getDate() + 1);
    }
  }
  return idx;
}

function monthLabel(d: Date) {
  return d.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
}

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function endOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

// Takvim grid'i (Pzt başlangıç)
function buildCalendarGrid(viewDate: Date) {
  const start = startOfMonth(viewDate);
  const end = endOfMonth(viewDate);

  // JS: 0=Pazar..6=Cumartesi. Biz Pzt=0 istiyoruz.
  const startDay = (start.getDay() + 6) % 7;
  const totalDays = end.getDate();

  const cells: { date: Date; inMonth: boolean }[] = [];

  // Önceki ayın son günleri
  for (let i = 0; i < startDay; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() - (startDay - i));
    cells.push({ date: d, inMonth: false });
  }

  // Bu ay
  for (let day = 1; day <= totalDays; day++) {
    cells.push({ date: new Date(viewDate.getFullYear(), viewDate.getMonth(), day), inMonth: true });
  }

  // Sonraki ay ile 6 satır (42 hücre) tamamla
  while (cells.length < 42) {
    const last = cells[cells.length - 1]!.date;
    const d = new Date(last);
    d.setDate(d.getDate() + 1);
    cells.push({ date: d, inMonth: false });
  }

  return cells;
}

export default function DashboardPage() {
  const router = useRouter();
  const { selectedTripId } = useSelectedTrip();

  const [plans, setPlans] = useState<DayPlan[]>([]);
  const [filterMode, setFilterMode] = useState<CalendarFilterMode>(() => {
    if (typeof window === "undefined") return "selected";
    try {
      const stored = localStorage.getItem(FILTER_LS_KEY);
      if (stored === "all" || stored === "selected") return stored;
    } catch {}
    return "selected";
  });

  const switchFilter = useCallback((mode: CalendarFilterMode) => {
    setFilterMode(mode);
    try { localStorage.setItem(FILTER_LS_KEY, mode); } catch {}
  }, []);

  const fetchTrips = useCallback(() => {
    if (!supabase) return;
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!session?.access_token) {
          // No session → clear stale plans immediately
          setPlans([]);
          return;
        }

        return fetch("/api/trips", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
      })
      .then((res) => res?.json())
      .then((data) => {
        if (!data?.trips) return;
        const mapped: DayPlan[] = data.trips.map(
          (t: { id: string; destination: string; startDate: string; endDate: string }) => {
            const s = new Date(t.startDate);
            const e = new Date(t.endDate);
            const days =
              Math.ceil((e.getTime() - s.getTime()) / 86_400_000) + 1;
            return {
              id: t.id,
              title: `${t.destination} ${days} Gün`,
              city: t.destination,
              startDate: t.startDate,
              endDate: t.endDate,
            };
          }
        );
        setPlans(mapped);
      })
      .catch((err) => console.error("Failed to fetch trips:", err));
  }, []);

  useEffect(() => {
    fetchTrips();
  }, [fetchTrips]);

  // Clear plans instantly on logout (no refresh needed)
  useEffect(() => {
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, sbSession) => {
      if (!sbSession?.user) {
        setPlans([]);
      } else {
        // User just logged in — re-fetch plans
        fetchTrips();
      }
    });

    return () => subscription.unsubscribe();
  }, [fetchTrips]);

  // Re-fetch when the page regains focus (e.g. after saving a new trip)
  useEffect(() => {
    const onFocus = () => fetchTrips();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchTrips]);

  // Filter plans based on toggle mode + selected trip
  const visiblePlans = useMemo(() => {
    if (filterMode === "all" || !selectedTripId) return plans;
    return plans.filter((p) => p.id === selectedTripId);
  }, [plans, filterMode, selectedTripId]);

  const todayKey = toYMD(new Date());
  const [viewDate, setViewDate] = useState(() => startOfMonth(new Date()));
  const [selectedKey, setSelectedKey] = useState<string>(todayKey);

  const planIndex = useMemo(() => buildPlanIndex(visiblePlans), [visiblePlans]);
  const selectedPlans = planIndex.get(selectedKey) ?? [];
  const hasPlan = selectedPlans.length > 0;

  const cells = useMemo(() => buildCalendarGrid(viewDate), [viewDate]);

  const weekDays = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

  return (
    <div className="mx-auto max-w-[1680px] px-4 py-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Takviminden yönet, planını büyüt.
        </p>
        <button
          onClick={() => router.push("/new-trip")}
          className="rounded-xl bg-white/10 px-4 py-2 text-sm text-slate-100 hover:bg-white/15 transition border border-white/10"
        >
          + Yeni Plan
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: Calendar */}
        <div className="lg:col-span-8 rounded-2xl border border-white/20 bg-[#0B0F19] backdrop-blur p-5 lg:p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-100">
              <CalendarDays className="w-5 h-5" />
              <div className="font-semibold capitalize">{monthLabel(viewDate)}</div>
            </div>

            <div className="flex items-center gap-3">
              {/* Filter toggle — premium segmented control */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => switchFilter("selected")}
                  className={[
                    "rounded-full px-2.5 py-1 text-[11px] font-medium transition-all flex items-center gap-1",
                    filterMode === "selected"
                      ? "bg-amber-400/15 text-amber-200 border border-amber-300/25 shadow-sm"
                      : "text-slate-400 hover:text-slate-200 border border-transparent",
                  ].join(" ")}
                >
                  <Filter className="w-3 h-3" />
                  Seçili Plan
                </button>
                <button
                  type="button"
                  onClick={() => switchFilter("all")}
                  className={[
                    "rounded-full px-2.5 py-1 text-[11px] font-medium transition-all",
                    filterMode === "all"
                      ? "bg-amber-400/15 text-amber-200 border border-amber-300/25 shadow-sm"
                      : "text-slate-400 hover:text-slate-200 border border-transparent",
                  ].join(" ")}
                >
                  Tüm Planlar
                </button>
              </div>

              {/* Month navigation */}
              <button
                onClick={() =>
                  setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                }
                className="rounded-lg p-2 hover:bg-white/10 transition"
                aria-label="Önceki ay"
              >
                <ChevronLeft className="w-4 h-4 text-slate-200" />
              </button>
              <button
                onClick={() =>
                  setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                }
                className="rounded-lg p-2 hover:bg-white/10 transition"
                aria-label="Sonraki ay"
              >
                <ChevronRight className="w-4 h-4 text-slate-200" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-2 lg:gap-3 text-xs lg:text-sm text-slate-200">
            {weekDays.map((w) => (
              <div key={w} className="px-2 lg:px-3">{w}</div>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-7 gap-2 lg:gap-3">
            {cells.map(({ date, inMonth }) => {
              const key = toYMD(date);
              const isToday = key === todayKey;
              const isSelected = key === selectedKey;
              const dayPlans = planIndex.get(key) ?? [];
              const hasDayPlan = dayPlans.length > 0;

              // 4-state cell styling: normal / plan / selected / selected+plan
              // Mobile: no scale — stronger bg, border, bar instead
              // Desktop: scale + glow on hover via md: prefix
              let cellStyle = "";
              if (isSelected && hasDayPlan) {
                cellStyle =
                  "bg-amber-400/15 border-amber-300/30 md:hover:scale-[1.07] md:hover:shadow-[0_0_15px_rgba(251,191,36,0.2)] md:hover:border-amber-300/50";
              } else if (isSelected) {
                cellStyle = "bg-white/10 border-white/20";
              } else if (hasDayPlan) {
                cellStyle =
                  "bg-amber-400/10 border-amber-300/25 md:hover:scale-[1.07] md:hover:shadow-[0_0_15px_rgba(251,191,36,0.15)] md:hover:border-amber-300/40 md:hover:bg-amber-400/15";
              } else {
                cellStyle =
                  "border-white/20 hover:border-white/30 hover:bg-white/5";
              }

              return (
                <button
                  key={key}
                  onClick={() => setSelectedKey(key)}
                  className={[
                    "relative overflow-hidden rounded-xl px-3 py-2 lg:px-4 lg:py-2.5 transition-all duration-200 origin-center",
                    "border",
                    inMonth ? "text-slate-100" : "text-slate-500",
                    isSelected ? "ring-2 ring-blue-400" : "",
                    cellStyle,
                  ].join(" ")}
                >
                  {/* gün numarası — ortalanmış */}
                  <div className="flex items-center justify-center">
                    <span className={["text-sm font-semibold", isToday ? "text-emerald-300" : ""].join(" ")}>
                      {date.getDate()}
                    </span>
                  </div>

                  {/* plan rozet — sağ üst köşe */}
                  {hasDayPlan && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Day card */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <div
            className={[
              "rounded-2xl border border-white/20 bg-[#0B0F19] backdrop-blur p-5 lg:p-6 transition-all duration-300",
              hasPlan ? "min-h-[210px]" : "min-h-[150px]",
            ].join(" ")}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-slate-200 text-sm lg:text-base">Seçili gün</div>
                <div className="text-slate-100 text-base lg:text-lg font-semibold mt-1">
                  {new Date(selectedKey).toLocaleDateString("tr-TR", {
                    weekday: "long",
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  })}
                </div>
              </div>

              {hasPlan ? (
                <div className="inline-flex items-center gap-2 rounded-xl bg-amber-300/10 border border-amber-300/20 px-3 py-1.5 text-amber-200">
                  <Sparkles className="w-4 h-4" />
                  Plan var
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-xl bg-sky-300/10 border border-sky-300/20 px-3 py-1.5 text-sky-200">
                  <Sparkles className="w-4 h-4" />
                  Keşif modu
                </div>
              )}
            </div>

            <div className="mt-4">
              {hasPlan ? (
                <div className="space-y-3">
                  {selectedPlans.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/20 bg-white/5 p-4 lg:p-5 hover:bg-white/10 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-slate-100 text-base lg:text-lg font-semibold">{p.title}</div>
                        <div className="text-slate-200 text-xs">
                          {p.startDate} → {p.endDate}
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2 text-slate-200 text-sm">
                        <MapPin className="w-4 h-4" />
                        {p.city}
                      </div>

                      <div className="mt-3 flex gap-2">
                        <button
                          className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-slate-100 hover:bg-white/15 transition"
                          onClick={() => router.push(`/trips/${p.id}`)}
                        >
                          Detay
                        </button>
                        <button
                          className="flex-1 rounded-xl bg-sky-400/15 border border-sky-400/20 px-3 py-2 text-sky-100 hover:bg-sky-400/20 transition"
                          onClick={() => router.push("/new-trip")}
                        >
                          Yeni plan ekle
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-white/20 bg-gradient-to-br from-sky-500/10 via-fuchsia-500/5 to-amber-400/10 p-4">
                  <div className="text-slate-100 text-base lg:text-lg font-semibold">
                    Plan yok — keşfetmek ister misin?
                  </div>
                  <p className="mt-2 text-slate-200 text-sm lg:text-base">
                    Bu gün için mini rota çıkaralım: “yakınlarda popüler yerler”, “az bilinen keşifler”,
                    “bütçe dostu öneriler” gibi.
                  </p>

                  <div className="mt-4 flex gap-2">
                    <button
                      className="flex-1 rounded-xl bg-sky-400/20 border border-sky-400/25 px-3 py-2 text-sky-100 hover:bg-sky-400/25 transition"
                      onClick={() => router.push("/new-trip")}
                    >
                      Keşif planı oluştur
                    </button>
                    <button
                      className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-slate-100 hover:bg-white/15 transition"
                      onClick={() => setSelectedKey(todayKey)}
                    >
                      Bugüne dön
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
