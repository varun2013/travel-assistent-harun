"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  MapPin,
  Calendar,
  Users,
  Sparkles,
  Send,
  ChevronUp,
  ChevronDown,
  Loader2,
  Compass,
  Bookmark,
  Heart,
  PenLine,
} from "lucide-react";
import PlanTimeline from "@/components/calendar/PlanTimeline";
import type { PlannedDay } from "@/components/calendar/PlanTimeline";
import { supabase } from "@/lib/supabaseClient";

type Session = {
  email?: string;
  loggedIn?: boolean;
};

type Pace = "yogun" | "dengeli" | "rahat";

const PACE_OPTIONS: { value: Pace; label: string; desc: string }[] = [
  { value: "yogun", label: "Yoğun", desc: "Sabah erken, gece geç" },
  { value: "dengeli", label: "Dengeli", desc: "Planlı ama rahat" },
  { value: "rahat", label: "Rahat", desc: "Az yer, çok his" },
];

/* ------------------------------------------------------------------ */
/*  Backbone steps                                                     */
/* ------------------------------------------------------------------ */

const BACKBONE_STEPS: { id: string; title: string; icon: typeof ArrowRight }[] = [
  { id: "create",  title: "Seyahat Olustur", icon: Sparkles },
  { id: "edit",    title: "Plani Duzenle",   icon: PenLine },
  { id: "explore", title: "Kesfet",          icon: Compass },
  { id: "saved",   title: "Kaydedilenler",   icon: Bookmark },
  { id: "liked",   title: "Begenilenler",    icon: Heart },
];

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  // Create-trip starter form state
  const [city, setCity] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [travelers, setTravelers] = useState("");
  const [pace, setPace] = useState<Pace>("dengeli");
  const [formError, setFormError] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(true);

  // DB trips for timeline (all user trips)
  const [dbTrips, setDbTrips] = useState<{ destination: string; start_date: string; end_date: string }[]>([]);

  const fetchDbTrips = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) return;
      const { data } = await supabase
        .from("trips")
        .select("destination, start_date, end_date")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("start_date", { ascending: true });
      if (data) setDbTrips(data);
    } catch {
      // non-critical
    }
  }, []);

  // Real chat state
  const [chatMessages, setChatMessages] = useState<
    { role: "user" | "assistant"; content: string }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const sendChatMessage = async () => {
    const msg = chatInput.trim();
    if (!msg || chatLoading) return;

    const userMsg = { role: "user" as const, content: msg };
    const next = [...chatMessages, userMsg];
    setChatMessages(next);
    setChatInput("");
    setChatLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next,
          context: {
            page: "home",
            destination: city || undefined,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
            tempo: PACE_OPTIONS.find((p) => p.value === pace)?.label,
            selectedDay: selectedDay || undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("[chat debug]", data?.error, data?.debug);
        }
        const code = data?.error ?? "UNKNOWN";
        if (code === "ENV_MISSING") {
          throw new Error(
            "Asistan su an hazir degil. Sunucu anahtari eksik. (Kod: ENV_MISSING)\n" +
            "- Local/WebContainer: .env.local dosyasina OPENAI_API_KEY ekle, dev server'i restart et.\n" +
            "- Vercel: Env Vars'i Production + Preview'a ekleyip Redeploy et."
          );
        }
        if (code === "OPENAI_AUTH") {
          throw new Error("Asistan baglanti hatasi: API anahtari gecersiz veya iptal edilmis. (Kod: OPENAI_AUTH)");
        }
        if (code === "RATE_LIMIT") {
          throw new Error("Asistan yogunluktan dolayi yanitlayamiyor. Biraz sonra tekrar dene. (Kod: RATE_LIMIT)");
        }
        throw new Error(data?.message || `Sunucu hatasi (${res.status})`);
      }
      const reply = data?.reply ?? "Bir hata olustu. Tekrar dene.";
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: reply },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Baglanti hatasi. Tekrar dene.";
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: errMsg },
      ]);
    } finally {
      setChatLoading(false);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  // Plan generation + contextual edit chat
  const [planGenerated, setPlanGenerated] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const [editHistory, setEditHistory] = useState<
    { role: "user" | "system"; text: string }[]
  >([]);
  const [selectedDay, setSelectedDay] = useState("");

  const createTripRef = useRef<HTMLElement>(null);
  const planSectionRef = useRef<HTMLDivElement>(null);

  const ASSISTANT_HINTS: Record<Pace, string> = {
    yogun: "Yoğun bir program seçtin. Daha fazla lokasyon optimize edeceğim.",
    dengeli: "Dengeli tempo — yürüyüş aralarında mola, akşam serbest.",
    rahat: "Daha az lokasyon, daha uzun molalar planlayacağım.",
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("travelmind_session");
      if (raw) {
        setSession(JSON.parse(raw));
      } else {
        setSession(null);
      }
    } catch {
      setSession(null);
    } finally {
      setIsLoading(false);
    }
    fetchDbTrips();
  }, [fetchDbTrips]);

  // Retry fetching DB trips when auth state changes (session restored)
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      if (s?.user) fetchDbTrips();
    });
    return () => subscription.unsubscribe();
  }, [fetchDbTrips]);

  const isLoggedIn = !!session?.loggedIn;

  // Default timeline dates: today → today+6 (always visible)
  const defaultTimeline = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const toISO = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    const end = new Date(now);
    end.setDate(end.getDate() + 6);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return {
      start: toISO(now),
      end: toISO(end),
      plannedDate: toISO(tomorrow),
    };
  }, []);

  // Resolve timeline range: use form dates if filled, otherwise defaults
  const tlStart = startDate || defaultTimeline.start;
  const tlEnd = endDate || defaultTimeline.end;

  // Build planned days: form dates + ALL user trips from DB
  const tlPlannedDays = useMemo(() => {
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const dayMap = new Map<string, string>(); // date → hint (first wins for hint)

    // 1) Add DB trips (all user trips)
    for (const trip of dbTrips) {
      const cur = new Date(trip.start_date + "T00:00:00");
      const last = new Date(trip.end_date + "T00:00:00");
      let dayNum = 1;
      while (cur <= last) {
        const iso = `${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`;
        if (!dayMap.has(iso)) {
          dayMap.set(iso, `${trip.destination} • Seyahat gunu ${dayNum}`);
        }
        cur.setDate(cur.getDate() + 1);
        dayNum++;
      }
    }

    // 2) Add/override with current form dates (higher priority)
    if (startDate && endDate) {
      const paceLabel = PACE_OPTIONS.find((p) => p.value === pace)?.label ?? "Dengeli";
      const dest = city || "Destinasyon";
      const cur = new Date(startDate + "T00:00:00");
      const last = new Date(endDate + "T00:00:00");
      let dayNum = 1;
      while (cur <= last) {
        const iso = `${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`;
        dayMap.set(iso, `${dest} • Gun ${dayNum} • ${paceLabel} tempo`);
        cur.setDate(cur.getDate() + 1);
        dayNum++;
      }
    }

    // 3) Fallback: if nothing found, mark tomorrow
    if (dayMap.size === 0) {
      dayMap.set(defaultTimeline.plannedDate, "Planli gun");
    }

    const days: PlannedDay[] = [];
    dayMap.forEach((hint, date) => days.push({ date, hint }));
    return days;
  }, [startDate, endDate, city, pace, defaultTimeline.plannedDate, dbTrips]);

  const handleCreateTrip = () => {
    setFormError("");

    if (!city.trim()) {
      setFormError("Lütfen bir şehir veya destinasyon gir.");
      return;
    }
    if (!startDate) {
      setFormError("Başlangıç tarihi seçmelisin.");
      return;
    }
    if (!endDate) {
      setFormError("Bitiş tarihi seçmelisin.");
      return;
    }
    if (new Date(endDate) < new Date(startDate)) {
      setFormError("Bitiş tarihi başlangıçtan önce olamaz.");
      return;
    }

    const paceLabel =
      PACE_OPTIONS.find((p) => p.value === pace)?.label ?? pace;

    setPlanGenerated(true);
    setEditHistory([
      {
        role: "system",
        text: `${city.trim()} planın oluşturuldu. ${paceLabel} tempoda, ${startDate} – ${endDate} arası.`,
      },
    ]);

    setTimeout(
      () =>
        planSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      100,
    );
  };

  /** Navigate to actual /new-trip with current form values */
  const handleProceedToTrip = () => {
    const params = new URLSearchParams();
    params.set("destination", city.trim());
    params.set("startDate", startDate);
    params.set("endDate", endDate);
    if (travelers) params.set("travelers", travelers);
    params.set("pace", pace);
    router.push(`/new-trip?${params.toString()}`);
  };

  /** Submit edit message in contextual chat */
  const handleEditSubmit = () => {
    const msg = editMessage.trim();
    if (!msg) return;

    setEditHistory((prev) => [
      ...prev,
      { role: "user", text: msg },
      { role: "system", text: `"${msg}" — planın güncelleniyor.` },
    ]);
    setEditMessage("");
  };

  const handleBackboneClick = (id: string) => {
    switch (id) {
      case "create":
        router.push("/new-trip");
        break;
      case "edit":
        if (planGenerated) {
          planSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          router.push("/trips");
        }
        break;
      case "explore":
        router.push("/explore");
        break;
      case "saved":
        router.push("/saved");
        break;
      case "liked":
        router.push("/saved?tab=liked");
        break;
    }
  };

  /* ---------------------------------------------------------------- */
  /*  Left column content                                              */
  /* ---------------------------------------------------------------- */

  const leftColumn = (
    <div className="space-y-16">
      {/* ── SECTION A — Hero ──────────────────────────────────────── */}
      <section className="space-y-6">
        <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.15]">
          Planını oluştur.{" "}
          <span className="text-amber-600 dark:text-amber-400">
            Pathory yürüsün.
          </span>
        </h1>

        <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 max-w-lg leading-relaxed">
          Takvim merkezli planla. Kesfet, kaydet, guncelle.
        </p>

        {!isLoading && (
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                router.push(isLoggedIn ? "/new-trip" : "/signup")
              }
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-50 px-6 py-3 text-sm font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors shadow-sm"
            >
              Yeni seyahat oluştur
              <ArrowRight className="w-4 h-4" />
            </button>

            {isLoggedIn && (
              <button
                type="button"
                onClick={() => router.push("/trips")}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-6 py-3 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Seyahatlerim
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── SECTION B — Quick Actions ───────────────────────────── */}
      <section>
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 dark:from-slate-900/90 dark:to-slate-800/60 border border-slate-700/50 p-6 sm:p-7 shadow-lg">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {BACKBONE_STEPS.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleBackboneClick(s.id)}
                  className="flex items-center gap-3 rounded-xl px-4 py-3.5 text-left transition-all hover:bg-white/[0.06] active:bg-white/[0.1] group"
                >
                  <span className="flex-none w-8 h-8 rounded-lg bg-slate-800/80 border border-slate-700/60 flex items-center justify-center group-hover:border-amber-500/40 transition-colors">
                    <Icon className="w-3.5 h-3.5 text-amber-400" />
                  </span>
                  <span className="text-[13px] font-semibold text-slate-200 leading-snug group-hover:text-amber-300 transition-colors">
                    {s.title}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-600 group-hover:text-amber-400 ml-auto shrink-0 opacity-0 group-hover:opacity-100 transition-all" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── SECTION C — Create Trip Starter ───────────────────────── */}
      <section ref={createTripRef} id="create-trip">
        <div className="rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-8 sm:p-10 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Hızlı başlat
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            {/* City */}
            <div className="sm:col-span-2">
              <label
                htmlFor="hp-city"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Şehir / Destinasyon
              </label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="hp-city"
                  type="text"
                  value={city}
                  onChange={(e) => { setCity(e.target.value); setFormError(""); }}
                  placeholder="Roma, Barcelona, İstanbul..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-50 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>
            </div>

            {/* Start date */}
            <div>
              <label
                htmlFor="hp-start"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Başlangıç tarihi
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="hp-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => { setStartDate(e.target.value); setFormError(""); }}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>
            </div>

            {/* End date */}
            <div>
              <label
                htmlFor="hp-end"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Bitiş tarihi
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="hp-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => { setEndDate(e.target.value); setFormError(""); }}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>
            </div>

            {/* Travelers */}
            <div className="sm:col-span-2">
              <label
                htmlFor="hp-travelers"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Kişi sayısı
              </label>
              <div className="relative">
                <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="hp-travelers"
                  type="number"
                  min="1"
                  value={travelers}
                  onChange={(e) => setTravelers(e.target.value)}
                  placeholder="2"
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-50 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                />
              </div>
            </div>
          </div>

          {/* Pace selector */}
          <div className="mb-6">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2.5">
              Gününü nasıl geçirmek istersin?
            </p>
            <div className="grid grid-cols-3 gap-2">
              {PACE_OPTIONS.map((opt) => {
                const selected = pace === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPace(opt.value)}
                    className={[
                      "rounded-xl border px-3 py-3 text-center transition-all",
                      selected
                        ? "border-amber-400 bg-amber-50 dark:bg-amber-500/10 shadow-[0_0_0_1px_rgba(251,191,36,0.4)]"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600",
                    ].join(" ")}
                  >
                    <p
                      className={[
                        "text-sm font-semibold",
                        selected
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-slate-700 dark:text-slate-300",
                      ].join(" ")}
                    >
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Validation error */}
          {formError && (
            <div className="mb-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 px-4 py-2.5">
              <p className="text-xs text-red-700 dark:text-red-300 font-medium">{formError}</p>
            </div>
          )}

          {/* Create action */}
          <button
            type="button"
            onClick={handleCreateTrip}
            className="w-full rounded-xl bg-slate-900 dark:bg-slate-50 px-6 py-3 text-sm font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 active:scale-[0.98] transition-all shadow-sm"
          >
            Planı oluştur
          </button>
        </div>

        {/* ── Plan Summary + Contextual Edit Chat ────────────────── */}
        {planGenerated && (
          <div
            ref={planSectionRef}
            className="mt-6 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-300"
          >
            {/* Plan summary card */}
            <div className="rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  Plan özeti
                </h3>
                <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-full">
                  Optimize edildi
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Destinasyon
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                    {city}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Tempo</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                    {PACE_OPTIONS.find((p) => p.value === pace)?.label}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Tarih</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                    {startDate} → {endDate}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Kişi</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                    {travelers || "1"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleProceedToTrip}
                className="mt-5 w-full rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-[0.98] px-5 py-2.5 text-sm font-semibold text-slate-950 transition-all shadow-sm"
              >
                Seyahati oluştur
              </button>
            </div>

            {/* Planı düzenle — contextual edit chat */}
            <div className="rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-50">
                  Planı düzenle
                </p>
              </div>

              {/* Chat history */}
              <div className="px-5 py-4 space-y-3 max-h-60 overflow-y-auto">
                {editHistory.map((m, i) =>
                  m.role === "system" ? (
                    <div
                      key={i}
                      className="max-w-[88%] rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 px-4 py-2.5"
                    >
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {m.text}
                      </p>
                    </div>
                  ) : (
                    <div key={i} className="flex justify-end">
                      <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-slate-900 dark:bg-slate-700 px-4 py-2.5">
                        <p className="text-xs text-white leading-relaxed">
                          {m.text}
                        </p>
                      </div>
                    </div>
                  ),
                )}
              </div>

              {/* Edit input */}
              <div className="px-5 pb-4">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5">
                  <input
                    type="text"
                    value={editMessage}
                    onChange={(e) => setEditMessage(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEditSubmit()}
                    placeholder="Programı biraz daha rahat yap"
                    className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-50 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleEditSubmit}
                    className="text-slate-400 hover:text-amber-500 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );

  /* ---------------------------------------------------------------- */
  /*  Right column — supportive assistant panel                        */
  /* ---------------------------------------------------------------- */

  const rightColumn = (
    <div className="lg:sticky lg:top-24">
      <div className="rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Panel header — clickable to toggle */}
        <button
          type="button"
          onClick={() => setAssistantOpen((v) => !v)}
          className="w-full px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center">
              <span className="text-sm font-bold text-slate-950">P</span>
            </div>
            <div className="text-left">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Pathory Asistan
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Seyahatin için hazır.
              </p>
            </div>
          </div>
          {assistantOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {/* Collapsible body — real chat */}
        <div
          className={[
            "transition-all duration-300 ease-in-out overflow-hidden flex flex-col",
            assistantOpen ? "max-h-[600px] opacity-100" : "max-h-0 opacity-0",
          ].join(" ")}
        >
          {/* Messages area */}
          <div className="px-5 pt-4 pb-2 space-y-3 max-h-80 overflow-y-auto">
            {chatMessages.length === 0 && (
              <div className="rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 px-4 py-2.5">
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  Planını birlikte netleştirelim. İstersen bir değişiklik yaz.
                </p>
              </div>
            )}

            {chatMessages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-slate-900 dark:bg-slate-700 px-4 py-2.5">
                    <p className="text-xs text-white leading-relaxed">
                      {m.content}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={i} className="max-w-[88%] rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 px-4 py-2.5">
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {m.content}
                  </p>
                </div>
              ),
            )}

            {chatLoading && (
              <div className="max-w-[88%] rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 px-4 py-2.5">
                <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <div className="px-5 pb-5 pt-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChatMessage()}
                placeholder="Bir şey sor veya planını düzenle..."
                className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-50 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={sendChatMessage}
                disabled={chatLoading || !chatInput.trim()}
                className="text-slate-400 hover:text-amber-500 transition-colors disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  /* ---------------------------------------------------------------- */
  /*  Render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 dark:bg-slate-950">
      {/* ── Plan Timeline — full-width control center at top ───── */}
      <div className="max-w-[1280px] mx-auto px-6 pt-8 sm:pt-12">
        <div className="rounded-2xl bg-gradient-to-b from-white to-slate-50/80 dark:from-slate-900/70 dark:to-slate-900/40 border border-slate-200/80 dark:border-slate-800/60 p-4 sm:p-5 shadow-sm">
          <p className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-[0.1em] mb-3">
            Plan Timeline
          </p>
          <PlanTimeline
            startDate={tlStart}
            endDate={tlEnd}
            plannedDays={tlPlannedDays}
            onSelect={(date) => setSelectedDay(date)}
          />
          {selectedDay && (
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Seçili gün:{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {selectedDay}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* ── Main content grid ──────────────────────────────────── */}
      <div className="max-w-[1280px] mx-auto px-6 py-10 sm:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-start">
          {/* Left — primary content */}
          <div className="lg:col-span-8">
            {leftColumn}
          </div>

          {/* Right — assistant panel */}
          <div className="lg:col-span-4">
            {rightColumn}
          </div>
        </div>
      </div>
    </div>
  );
}
