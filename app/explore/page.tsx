"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Star,
  Loader2,
  Search,
  UtensilsCrossed,
  Coffee,
  Landmark,
  LogIn,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { getSession } from "@/lib/authStorage";
import { PrimaryButton } from "@/components/primary-button";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface Place {
  place_id: string;
  name: string;
  category: string;
  rating: number | null;
  user_ratings_total: number | null;
  price_level: number | null;
  address: string;
  lat: number;
  lng: number;
  photo_ref: string | null;
  open_now: boolean | null;
  source: string;
}

const TYPES = [
  { value: "restaurant", label: "Restoran", icon: UtensilsCrossed },
  { value: "cafe", label: "Kafe", icon: Coffee },
  { value: "tourist_attraction", label: "Gezilecek Yer", icon: Landmark },
] as const;

type PlaceType = (typeof TYPES)[number]["value"];

/* ------------------------------------------------------------------ */
/*  Place Card                                                         */
/* ------------------------------------------------------------------ */

function PlaceCard({ place }: { place: Place }) {
  const photoUrl = place.photo_ref
    ? `https://maps.googleapis.com/maps/api/place/photo?maxwidth=400&photo_reference=${place.photo_ref}&key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}`
    : null;

  const priceLabel = place.price_level
    ? "$".repeat(place.price_level)
    : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 overflow-hidden shadow-sm hover:shadow-md hover:border-amber-300 dark:hover:border-amber-500/50 transition-all">
      {/* Photo */}
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={place.name}
          className="w-full h-36 object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-36 bg-gradient-to-br from-amber-100 to-sky-100 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center">
          <MapPin className="w-8 h-8 text-slate-400" />
        </div>
      )}

      {/* Content */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
          {place.name}
        </h3>

        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
          {place.address}
        </p>

        {/* Meta row */}
        <div className="mt-2 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          {place.rating != null && (
            <span className="flex items-center gap-0.5">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              {place.rating.toFixed(1)}
              {place.user_ratings_total != null && (
                <span className="text-slate-400 dark:text-slate-500 ml-0.5">
                  ({place.user_ratings_total})
                </span>
              )}
            </span>
          )}
          {priceLabel && (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              {priceLabel}
            </span>
          )}
          {place.open_now != null && (
            <span
              className={
                place.open_now
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-500 dark:text-red-400"
              }
            >
              {place.open_now ? "Açık" : "Kapalı"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Skeleton Card                                                      */
/* ------------------------------------------------------------------ */

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 overflow-hidden animate-pulse">
      <div className="w-full h-36 bg-slate-200 dark:bg-slate-700" />
      <div className="p-4 space-y-2">
        <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
        <div className="h-3 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
        <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function ExplorePage() {
  const router = useRouter();

  const [isAuth, setIsAuth] = useState<boolean | null>(null);
  const [city, setCity] = useState("");
  const [searchCity, setSearchCity] = useState("");
  const [type, setType] = useState<PlaceType>("restaurant");
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auth check + detect city from active trip
  useEffect(() => {
    const session = getSession();
    if (!session?.loggedIn) {
      setIsAuth(false);
      return;
    }
    setIsAuth(true);

    // Try to get city from the user's most recent/active trip
    if (!supabase) return;

    // Local const so TS narrows to non-null inside the .then() closure
    const sb = supabase;

    sb.auth.getUser().then(({ data }) => {
      if (!data.user) return;

      const today = new Date().toISOString().split("T")[0];

      sb
        .from("trips")
        .select("destination")
        .eq("user_id", data.user.id)
        .eq("status", "active")
        .lte("start_date", today)
        .gte("end_date", today)
        .order("start_date", { ascending: false })
        .limit(1)
        .then(({ data: trips }) => {
          if (trips && trips.length > 0) {
            setCity(trips[0].destination);
            setSearchCity(trips[0].destination);
          }
        });
    });
  }, []);

  const fetchPlaces = useCallback(
    async (targetCity: string, targetType: PlaceType) => {
      if (!targetCity.trim()) return;

      setLoading(true);
      setError(null);
      setPlaces([]);

      try {
        const params = new URLSearchParams({
          city: targetCity.trim(),
          type: targetType,
          limit: "20",
        });

        const res = await fetch(`/api/places?${params}`);
        const json = await res.json();

        if (!res.ok || !json.ok) {
          setError(json.message || "Mekanlar yüklenirken bir hata oluştu.");
          return;
        }

        setPlaces(json.items ?? []);
      } catch {
        setError("Mekanlar yüklenirken bir hata oluştu. Lütfen tekrar dene.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Auto-fetch when searchCity is set from active trip
  useEffect(() => {
    if (searchCity) {
      fetchPlaces(searchCity, type);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchCity]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!city.trim()) return;
    setSearchCity(city.trim());
    fetchPlaces(city.trim(), type);
  };

  const handleTypeChange = (newType: PlaceType) => {
    setType(newType);
    if (searchCity) {
      fetchPlaces(searchCity, newType);
    }
  };

  // Not authenticated
  if (isAuth === false) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="max-w-3xl mx-auto px-4 py-20 flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-4">
            <LogIn className="w-7 h-7 text-amber-600 dark:text-amber-400" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
            Keşfet sayfasını kullanmak için giriş yapmalısın
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
            Hesabınla giriş yaparak seyahat destinasyonlarındaki mekanları keşfedebilirsin.
          </p>
          <PrimaryButton onClick={() => router.push("/login")}>
            Giriş Yap
          </PrimaryButton>
        </div>
      </div>
    );
  }

  // Still checking auth
  if (isAuth === null) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="max-w-4xl mx-auto px-4 py-10">
          <div className="h-8 w-48 bg-slate-200 dark:bg-slate-700 rounded animate-pulse mb-8" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="max-w-4xl mx-auto px-4 py-10">
        {/* Header */}
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 mb-6">
          Keşfet
        </h1>

        {/* Search bar */}
        <form onSubmit={handleSearch} className="flex gap-2 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Şehir adı gir (örn: Paris, Roma, İstanbul)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-50 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
          <PrimaryButton
            type="submit"
            disabled={!city.trim() || loading}
            className="px-5"
          >
            Ara
          </PrimaryButton>
        </form>

        {/* Type tabs */}
        <div className="flex gap-2 mb-6">
          {TYPES.map((t) => {
            const Icon = t.icon;
            const active = type === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => handleTypeChange(t.value)}
                className={[
                  "flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-all",
                  active
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700",
                ].join(" ")}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Mekanlar yükleniyor...
            </p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl p-4 mb-6">
            <p className="text-red-800 dark:text-red-300 text-sm">{error}</p>
          </div>
        )}

        {/* Empty state — no search yet */}
        {!loading && !error && places.length === 0 && !searchCity && (
          <div className="flex flex-col items-center justify-center text-center py-16">
            <span className="text-5xl mb-4">🔍</span>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Bir şehir ara
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs">
              Seyahat planındaki şehri veya keşfetmek istediğin bir şehri yaz, mekanları listeleyelim.
            </p>
          </div>
        )}

        {/* Empty state — search returned nothing */}
        {!loading && !error && places.length === 0 && searchCity && (
          <div className="flex flex-col items-center justify-center text-center py-16">
            <span className="text-5xl mb-4">🏙️</span>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Sonuç bulunamadı
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs">
              &ldquo;{searchCity}&rdquo; için {TYPES.find((t) => t.value === type)?.label.toLowerCase()} bulunamadı. Farklı bir şehir veya kategori dene.
            </p>
          </div>
        )}

        {/* Results grid */}
        {!loading && places.length > 0 && (
          <>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              {searchCity} &middot; {places.length} sonuç
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {places.map((p) => (
                <PlaceCard key={p.place_id} place={p} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
