"use client";

import { useState, FormEvent, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Calendar,
  Wallet,
  Users,
  Loader2,
  Save,
  X,
  ArrowLeft,
  MapPinOff,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Send,
} from "lucide-react";
import { getSession } from "@/lib/authStorage";
import { supabase } from "@/lib/supabaseClient";
import { toLocalISODate } from "@/lib/dateUtils";
import { GoogleMap, LoadScript, Autocomplete } from "@react-google-maps/api";

interface DayPlan {
  day: number;
  title: string;
  activities: string[];
}

interface Itinerary {
  destination: string;
  days: DayPlan[];
  estimatedBudget: number;
}

interface SavedItinerary {
  id: string;
  destination: string;
  startDate: string;
  endDate: string;
  budget: string;
  travelers: string;
  preferences: string;
  specialNotes?: string;
  itinerary: Itinerary;
}

const CURRENCIES = [
  { code: "TRY", symbol: "\u20BA" },
  { code: "USD", symbol: "$" },
  { code: "EUR", symbol: "\u20AC" },
] as const;

const hasMapKey = !!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

export default function NewTripPage() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    destination: "",
    startDate: "",
    endDate: "",
    budget: "",
    travelers: "",
    preferences: "",
    aiNotes: "",
    specialNotes: "",
  });

  const [budgetCurrency, setBudgetCurrency] = useState<string>("EUR");
  const todayStr = toLocalISODate();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [validationError, setValidationError] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState(false);
  const [destinationLat, setDestinationLat] = useState<number | null>(null);
  const [destinationLng, setDestinationLng] = useState<number | null>(null);
  const [destinationPlaceId, setDestinationPlaceId] = useState<string | null>(
    null
  );

  // Mini chat state
  const [chatOpen, setChatOpen] = useState(false);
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
            page: "new-trip",
            destination: formData.destination || undefined,
            startDate: formData.startDate || undefined,
            endDate: formData.endDate || undefined,
            budget: formData.budget || undefined,
            travelers: formData.travelers || undefined,
            note: formData.aiNotes || undefined,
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

  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  const [map, setMap] = useState<google.maps.Map | null>(null);

  const mapContainerStyle = {
    width: "100%",
    height: "260px",
  };

  const [mapCenter, setMapCenter] = useState({
    lat: 41.0082,
    lng: 28.9784,
  });

  const currencySymbol =
    CURRENCIES.find((c) => c.code === budgetCurrency)?.symbol ?? "\u20AC";

  useEffect(() => {
    const session = getSession();
    if (!session || !session.loggedIn) {
      router.push("/login");
      return;
    }

    setUserId(session?.userId ?? "");
  }, [router]);

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const handlePlaceChanged = () => {
    const ac = autocompleteRef.current;
    if (!ac) return;

    const place = ac.getPlace();
    const name = place?.name || "";
    const loc = place?.geometry?.location;
    const pid = place?.place_id || null;

    if (name) setFormData((p) => ({ ...p, destination: name }));

    if (loc) {
      const lat = loc.lat();
      const lng = loc.lng();
      setDestinationLat(lat);
      setDestinationLng(lng);
      setMapCenter({ lat, lng });
      if (map) {
        map.panTo({ lat, lng });
        map.setZoom(12);
      }
    }
    if (pid) setDestinationPlaceId(pid);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError("");
    setError(null);
    setSaveSuccess(false);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startDate = new Date(formData.startDate);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(formData.endDate);
    endDate.setHours(0, 0, 0, 0);

    if (startDate < today) {
      setValidationError("Geçmiş tarihe plan oluşturamazsın. Lütfen bugünü veya ileri bir tarihi seç.");
      return;
    }

    if (endDate < startDate) {
      setValidationError("Bitiş tarihi başlangıç tarihinden önce olamaz.");
      return;
    }

    setLoading(true);
    setItinerary(null);

    try {
      const session = getSession();
      const currentUserId = session?.userId ?? userId ?? null;

      const response = await fetch("/api/generate-itinerary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...formData,
          budgetCurrency,
          userId: currentUserId,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        setError(
          err?.error ||
            "Seyahat planı oluşturulurken bir hata oluştu. Lütfen tekrar deneyin."
        );
        setLoading(false);
        return;
      }

      const data = await response.json();
      setItinerary(data);
      setLoading(false);
    } catch (error) {
      console.error("Error:", error);
      setError(
        "Seyahat planı oluşturulurken bir hata oluştu. Lütfen tekrar deneyin."
      );
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!itinerary) {
      setError("Önce bir plan oluşturmalısın.");
      return;
    }

    try {
      setError(null);
      setSaveSuccess(false);
      setSaving(true);

      if (!supabase) {
        setError(
          "Supabase yapılandırılmamış. Lütfen yöneticiyle iletişime geçin."
        );
        return;
      }
      const {
        data: { session: sbSession },
      } = await supabase.auth.getSession();
      if (!sbSession?.access_token) {
        setError("Oturum bulunamadı. Lütfen tekrar giriş yapın.");
        return;
      }

      const response = await fetch("/api/trips", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sbSession.access_token}`,
        },
        body: JSON.stringify({
          destination: formData.destination,
          startDate: formData.startDate,
          endDate: formData.endDate,
          budget: formData.budget,
          travelers: formData.travelers,
          preferences: formData.aiNotes,
          itinerary,
          specialNotes: formData.aiNotes,
          destinationPlaceId: destinationPlaceId,
          destinationLat: destinationLat,
          destinationLng: destinationLng,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        console.error("Trip save failed:", err);

        const errorMap: Record<string, string> = {
          missing_auth: "Oturum bulunamadı. Lütfen tekrar giriş yapın.",
          no_user: "Geçersiz oturum. Lütfen tekrar giriş yapın.",
          start_date_in_past: "Geçmiş tarihe plan oluşturamazsın. Lütfen bugünü veya ileri bir tarihi seç.",
          end_before_start: "Bitiş tarihi başlangıç tarihinden önce olamaz.",
          rls_denied: "Veritabanı izni reddedildi. Lütfen yöneticiyle iletişime geçin.",
        };

        setError(
          errorMap[err?.error] ||
            "Seyahat kaydedilirken bir hata oluştu. Lütfen tekrar dene."
        );
        return;
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      console.error("Trip save failed (catch):", err);
      setError("Seyahat kaydedilirken beklenmeyen bir hata oluştu.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearPlan = () => {
    setItinerary(null);
    setSaveSuccess(false);
  };

  /* ---- Map or fallback ---- */
  const mapFallback = (
    <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-8 flex flex-col items-center justify-center text-center gap-3">
      <MapPinOff className="w-10 h-10 text-slate-400" />
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
        Harita şu an yüklenemedi
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
        Yine de şehir seçerek devam edebilirsin.
      </p>
    </div>
  );

  const cityInput = (
    <input
      id="destination"
      type="text"
      required
      value={formData.destination}
      onChange={(e) => {
        const value = e.target.value;
        const formatted =
          value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
        setFormData({ ...formData, destination: formatted });
      }}
      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
      placeholder="Örn: Paris, Roma, Barcelona"
    />
  );

  /* ---- Render ---- */
  const formContent = (
    <>
      {/* Map + city input — visually connected */}
      <div className="space-y-0">
        {/* Map */}
        <div className="rounded-t-xl overflow-hidden">
          {!hasMapKey || mapsError ? (
            mapFallback
          ) : (
            <GoogleMap
              mapContainerStyle={mapContainerStyle}
              center={mapCenter}
              zoom={10}
              onLoad={(m) => setMap(m)}
              options={{
                disableDefaultUI: true,
                zoomControl: true,
                mapTypeControl: false,
                streetViewControl: false,
              }}
            />
          )}
        </div>

        {/* City input */}
        <div className="pt-4">
          <label
            htmlFor="destination"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Gidilecek Şehir
          </label>
          <div className="relative">
            <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />

            {mapsReady && !mapsError ? (
              <Autocomplete
                onLoad={(ac) => {
                  autocompleteRef.current = ac;
                }}
                onPlaceChanged={handlePlaceChanged}
              >
                {cityInput}
              </Autocomplete>
            ) : (
              cityInput
            )}
          </div>
        </div>
      </div>

      {/* Dates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label
            htmlFor="startDate"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Başlangıç Tarihi
          </label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              id="startDate"
              type="date"
              required
              min={todayStr}
              value={formData.startDate}
              onChange={(e) => {
                setFormData({ ...formData, startDate: e.target.value });
                setValidationError("");
              }}
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="endDate"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Bitiş Tarihi
          </label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              id="endDate"
              type="date"
              required
              min={formData.startDate || todayStr}
              value={formData.endDate}
              onChange={(e) => {
                setFormData({ ...formData, endDate: e.target.value });
                setValidationError("");
              }}
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Budget with currency selector + travelers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label
            htmlFor="budget"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Bütçe
          </label>

          {/* Currency segmented control */}
          <div className="flex items-center gap-1 mb-2">
            {CURRENCIES.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => setBudgetCurrency(c.code)}
                className={[
                  "px-3 py-1 rounded-full text-xs font-semibold transition-all",
                  budgetCurrency === c.code
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700",
                ].join(" ")}
              >
                {c.symbol} {c.code}
              </button>
            ))}
          </div>

          <div className="relative">
            <Wallet className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              id="budget"
              type="number"
              required
              min="0"
              value={formData.budget}
              onChange={(e) =>
                setFormData({ ...formData, budget: e.target.value })
              }
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
              placeholder={`1000`}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="travelers"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            Kişi Sayısı
          </label>
          <div className="relative mt-[34px]">
            <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              id="travelers"
              type="number"
              required
              min="1"
              value={formData.travelers}
              onChange={(e) =>
                setFormData({ ...formData, travelers: e.target.value })
              }
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
              placeholder="2"
            />
          </div>
        </div>
      </div>

      {/* Single AI note textarea */}
      <div>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-slate-200 mb-1.5">
          <Sparkles className="w-4 h-4 text-amber-500" />
          Yapay zekaya not (isteğe bağlı)
        </label>
        <p className="text-xs text-gray-500 dark:text-slate-400 mb-2">
          Örn: kalabalık yer sevmem, vegan restoran isterim, günde max 8 saat
          gezmek istiyorum...
        </p>
        <textarea
          rows={4}
          value={formData.aiNotes}
          onChange={(e) =>
            setFormData((prev) => ({ ...prev, aiNotes: e.target.value }))
          }
          className="w-full rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
          placeholder="Burayı da gezmek istiyorum, şu tarz yerleri seviyorum, kalabalık yerlerden kaçınırım..."
        />
      </div>

      {validationError && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800 text-sm font-medium">
            {validationError}
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-gray-900 text-white py-3 rounded-lg hover:bg-gray-800 font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {loading ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            Plan Oluşturuluyor...
          </>
        ) : (
          "Plan Oluştur"
        )}
      </button>
    </>
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <button
        onClick={handleBack}
        className="inline-flex items-center gap-2 rounded-full border border-slate-600 bg-slate-900/70 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Geri
      </button>

      <div className="mb-6 mt-6">
        <h1 className="text-slate-900 dark:text-slate-100 font-bold tracking-tight text-3xl md:text-4xl mb-2">
          Yeni Seyahat Planı
        </h1>
        <p className="text-slate-600 dark:text-slate-300 text-sm md:text-base">
          Bilgilerini gir, yapay zekâ senin için mükemmel rotayı oluştursun
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900/80 rounded-xl shadow-lg p-8 mb-8">
        {hasMapKey && !mapsError ? (
          <LoadScript
            googleMapsApiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!}
            libraries={["places"]}
            onLoad={() => setMapsReady(true)}
            onError={() => setMapsError(true)}
          >
            <form onSubmit={handleSubmit} className="space-y-6">
              {formContent}
            </form>
          </LoadScript>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {formContent}
          </form>
        )}
      </div>

      {/* ── Asistanla netleştir — collapsible mini chat ─────── */}
      <div className="bg-white dark:bg-slate-900/80 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 mb-8 overflow-hidden">
        <button
          type="button"
          onClick={() => setChatOpen((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-amber-500 flex items-center justify-center">
              <span className="text-xs font-bold text-slate-950">P</span>
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Asistanla netleştir
            </p>
          </div>
          {chatOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        <div
          className={[
            "transition-all duration-300 ease-in-out overflow-hidden",
            chatOpen ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0",
          ].join(" ")}
        >
          {/* Messages */}
          <div className="px-6 pt-2 pb-2 space-y-3 max-h-64 overflow-y-auto">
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
          <div className="px-6 pb-5 pt-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChatMessage()}
                placeholder="Bütçeyi düşür, daha rahat tempo yap..."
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

      {loading && (
        <div className="bg-white rounded-xl shadow-lg p-8 mb-8 animate-pulse">
          {/* skeleton */}
        </div>
      )}

      {!loading && error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 mb-8">
          <p className="text-red-800 text-sm font-medium">{error}</p>
        </div>
      )}

      {!loading &&
        !error &&
        itinerary &&
        itinerary.days &&
        itinerary.days.length > 0 && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-lg p-8">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-3xl font-bold text-gray-900">
                    {formData.destination.toUpperCase()}
                  </h2>
                  <p className="text-gray-600 mt-1">
                    {itinerary.days.length} Günlük Seyahat Planı
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-600">Tahmini Bütçe</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {itinerary.estimatedBudget.toLocaleString("tr-TR")}{" "}
                    {currencySymbol}
                  </p>
                </div>
              </div>

              <div className="mb-6">
                <img
                  src={`https://source.unsplash.com/featured/?${encodeURIComponent(
                    formData.destination
                  )},travel`}
                  alt={formData.destination}
                  className="w-full h-48 object-cover rounded-xl"
                />
              </div>

              <div className="space-y-4 mb-6">
                {itinerary.days.map((day) => (
                  <div key={day.day} className="bg-gray-50 rounded-lg p-6">
                    <h3 className="text-lg font-bold text-gray-900 mb-2">
                      Gün {day.day}: {day.title}
                    </h3>
                    <ul className="space-y-2">
                      {day.activities.map((activity, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-gray-700"
                        >
                          <span className="text-gray-400 mt-1">&bull;</span>
                          <span>{activity}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {saveSuccess && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
                  <p className="text-green-800 text-sm font-medium">
                    Seyahat planı kaydedildi. Dashboard&apos;dan
                    görüntüleyebilirsiniz.
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 bg-gray-900 text-white py-3 rounded-lg hover:bg-gray-800 font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-5 h-5" />
                  {saving ? "Kaydediliyor..." : "Kaydet"}
                </button>
                <button
                  onClick={handleClearPlan}
                  className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-lg hover:bg-gray-200 font-medium transition-colors flex items-center justify-center gap-2"
                >
                  <X className="w-5 h-5" />
                  Planı Temizle
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
