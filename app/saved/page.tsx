"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  Heart,
  MapPin,
  CalendarDays,
  Users,
  ChevronRight,
  LogIn,
  Loader2,
  Plus,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { PrimaryButton } from "@/components/primary-button";
import AddToPlanModal, { type AddToPlanItem } from "@/components/AddToPlanModal";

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
};

type SavedEntry = {
  saveId: string;
  savedAt: string;
  tripId: string;
  trip: Trip | null;
};

type LikedEntry = {
  likeId: string;
  likedAt: string;
  tripId: string;
  trip: Trip | null;
};

type Tab = "saved" | "liked";
type PageState = "loading" | "no-auth" | "error" | "ready";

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

/* ------------------------------------------------------------------ */
/*  Trip Card (shared by both tabs)                                    */
/* ------------------------------------------------------------------ */

function TripCard({
  trip,
  actionIcon,
  actionTitle,
  onAction,
  isRemoving,
  onClick,
  onAddToPlan,
  source,
}: {
  trip: Trip;
  actionIcon: React.ReactNode;
  actionTitle: string;
  onAction: () => void;
  isRemoving: boolean;
  onClick: () => void;
  onAddToPlan: () => void;
  source: "saved" | "liked";
}) {
  return (
    <div className="group relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-5 pr-10 shadow-sm hover:shadow-md hover:border-amber-300 dark:hover:border-amber-500/50 transition-all">
      {/* Remove action — top right */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onAction(); }}
        disabled={isRemoving}
        className="absolute top-3 right-3 z-10 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
        title={actionTitle}
      >
        {actionIcon}
      </button>

      {/* Chevron — absolute bottom-right, never overlaps action icon */}
      <ChevronRight className="absolute right-3 bottom-4 w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-amber-500 transition-colors pointer-events-none" />

      {/* Click to navigate */}
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left"
      >
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate pr-8 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
          <MapPin className="inline w-4 h-4 mr-1 -mt-0.5 text-amber-500" />
          {trip.destination}
        </h3>

        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
          <CalendarDays className="w-3.5 h-3.5" />
          {formatDate(trip.start_date)} – {formatDate(trip.end_date)}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          {trip.travelers && (
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-sky-500" />
              {trip.travelers} kisi
            </span>
          )}
          {trip.budget && (
            <span className="font-medium">
              {trip.budget.toLocaleString("tr-TR")} TL
            </span>
          )}
        </div>
      </button>

      {/* + Planına ekle */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onAddToPlan(); }}
        className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Planına ekle
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function SavedPage() {
  const router = useRouter();
  const [pageState, setPageState] = useState<PageState>("loading");
  const [saves, setSaves] = useState<SavedEntry[]>([]);
  const [likes, setLikes] = useState<LikedEntry[]>([]);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<AddToPlanItem | null>(null);

  /* ── Read initial tab from URL (?tab=liked | ?tab=saved) ───────── */
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "saved";
    const p = new URLSearchParams(window.location.search);
    const t = p.get("tab");
    return t === "liked" ? "liked" : "saved";
  });

  /* ── Switch tab: update state + URL (no navigation, no re-mount) ─ */
  const switchTab = useCallback((tab: Tab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState({}, "", url.toString());
    if (process.env.NODE_ENV === "development") {
      console.log("[SavedPage] switchTab →", tab);
    }
  }, []);

  /* ── Auth token helper ─────────────────────────────────────────── */
  const getToken = useCallback(async (): Promise<string | null> => {
    if (!supabase) return null;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return null;
    const session = await supabase.auth.getSession();
    return session.data.session?.access_token ?? null;
  }, []);

  /* ── Fetch saved trips ─────────────────────────────────────────── */
  const fetchSavedTrips = useCallback(async (token: string) => {
    const res = await fetch("/api/saved/trips", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = await res.json();
    if (process.env.NODE_ENV === "development") {
      console.log("[SavedPage] fetchSavedTrips →", { ok: res.ok, count: json.saves?.length ?? 0 });
    }
    if (!res.ok) {
      if (json?.error === "no_user" || json?.error === "missing_auth") return "no-auth";
      throw new Error(json?.error ?? "saved_fetch_failed");
    }
    return json.saves ?? [];
  }, []);

  /* ── Fetch liked trips ─────────────────────────────────────────── */
  const fetchLikedTrips = useCallback(async (token: string) => {
    const res = await fetch("/api/liked/trips", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const json = await res.json();
    if (process.env.NODE_ENV === "development") {
      console.log("[SavedPage] fetchLikedTrips →", { ok: res.ok, count: json.likes?.length ?? 0 });
    }
    if (!res.ok) {
      if (json?.error === "no_user" || json?.error === "missing_auth") return "no-auth";
      throw new Error(json?.error ?? "liked_fetch_failed");
    }
    return json.likes ?? [];
  }, []);

  /* ── Load both lists on mount ──────────────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getToken();
      if (cancelled) return;
      if (!token) { setPageState("no-auth"); return; }

      try {
        const [savedResult, likedResult] = await Promise.all([
          fetchSavedTrips(token),
          fetchLikedTrips(token),
        ]);
        if (cancelled) return;
        if (savedResult === "no-auth" || likedResult === "no-auth") {
          setPageState("no-auth");
          return;
        }
        setSaves(savedResult as SavedEntry[]);
        setLikes(likedResult as LikedEntry[]);
        setPageState("ready");
        if (process.env.NODE_ENV === "development") {
          console.log("[SavedPage] ready →", {
            saves: (savedResult as SavedEntry[]).length,
            likes: (likedResult as LikedEntry[]).length,
          });
        }
      } catch (err) {
        if (cancelled) return;
        console.error("[SavedPage] fetch error:", err);
        setPageState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [getToken, fetchSavedTrips, fetchLikedTrips]);

  const handleUnsave = async (tripId: string) => {
    if (!supabase) return;
    setRemovingId(tripId);

    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    try {
      await fetch(`/api/saved/trips?trip_id=${tripId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setSaves((prev) => prev.filter((s) => s.tripId !== tripId));
    } catch {
      // silent
    } finally {
      setRemovingId(null);
    }
  };

  const handleUnlike = async (tripId: string) => {
    if (!supabase) return;
    setRemovingId(tripId);

    const session = await supabase.auth.getSession();
    const token = session.data.session?.access_token;
    if (!token) return;

    try {
      await fetch(`/api/liked/trips?trip_id=${tripId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setLikes((prev) => prev.filter((l) => l.tripId !== tripId));
    } catch {
      // silent
    } finally {
      setRemovingId(null);
    }
  };

  /* ---------------------------------------------------------------- */
  /*  Render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-b from-amber-50/50 via-white to-sky-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="max-w-3xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            Koleksiyonum
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Kaydettiklerin ve begendiklerin burada.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-8 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/40 w-fit">
          <button
            type="button"
            onClick={() => switchTab("saved")}
            className={[
              "flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-all",
              activeTab === "saved"
                ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200",
            ].join(" ")}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Kaydedilenler
            {saves.length > 0 && (
              <span className="ml-1 text-[10px] font-semibold bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded-full">
                {saves.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => switchTab("liked")}
            className={[
              "flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-all",
              activeTab === "liked"
                ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200",
            ].join(" ")}
          >
            <Heart className="w-3.5 h-3.5" />
            Begenilenler
            {likes.length > 0 && (
              <span className="ml-1 text-[10px] font-semibold bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 px-1.5 py-0.5 rounded-full">
                {likes.length}
              </span>
            )}
          </button>
        </div>

        {/* Loading */}
        {pageState === "loading" && (
          <div className="flex justify-center py-20">
            <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
          </div>
        )}

        {/* No Auth */}
        {pageState === "no-auth" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-4">
              <LogIn className="w-7 h-7 text-amber-600 dark:text-amber-400" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Koleksiyonunu gormek icin giris yap
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
              Hesabinla giris yaparak kaydettigi ve begendigi seyahatlerini goruntule.
            </p>
            <PrimaryButton onClick={() => router.push("/login")}>
              Giris Yap
            </PrimaryButton>
          </div>
        )}

        {/* Error */}
        {pageState === "error" && (
          <div className="flex flex-col items-center justify-center text-center py-20">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
              Bir hata olustu
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Sayfayi yenileyerek tekrar dene.
            </p>
            <PrimaryButton onClick={() => window.location.reload()}>
              Yenile
            </PrimaryButton>
          </div>
        )}

        {/* ── Saved tab (self-contained: list + own empty state) ──── */}
        {pageState === "ready" && activeTab === "saved" && (
          saves.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {saves.map((s) => {
                const trip = s.trip;
                if (!trip) return null;
                return (
                  <TripCard
                    key={s.saveId}
                    trip={trip}
                    actionIcon={<Bookmark className="w-4 h-4 text-amber-500 fill-amber-500" />}
                    actionTitle="Kaydi kaldir"
                    onAction={() => handleUnsave(s.tripId)}
                    isRemoving={removingId === s.tripId}
                    onClick={() => router.push(`/trips/${trip.id}`)}
                    source="saved"
                    onAddToPlan={() =>
                      setModalItem({
                        title: trip.destination,
                        city: trip.destination,
                        item_type: "place",
                        source: "saved",
                      })
                    }
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-20">
              <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/10 flex items-center justify-center mb-4">
                <Bookmark className="w-7 h-7 text-amber-600 dark:text-amber-400" />
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
                Henuz kaydettigin bir seyahat yok
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
                Seyahatlerim sayfasinda kartlardaki kaydet butonuna tiklayarak seyahatleri buraya ekleyebilirsin.
              </p>
              <PrimaryButton onClick={() => router.push("/trips")}>
                Seyahatlerime Git
              </PrimaryButton>
            </div>
          )
        )}

        {/* ── Liked tab (self-contained: list + own empty state) ──── */}
        {pageState === "ready" && activeTab === "liked" && (
          likes.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {likes.map((l) => {
                const trip = l.trip;
                if (!trip) return null;
                return (
                  <TripCard
                    key={l.likeId}
                    trip={trip}
                    actionIcon={<Heart className="w-4 h-4 text-rose-500 fill-rose-500" />}
                    actionTitle="Begeniyi kaldir"
                    onAction={() => handleUnlike(l.tripId)}
                    isRemoving={removingId === l.tripId}
                    onClick={() => router.push(`/trips/${trip.id}`)}
                    source="liked"
                    onAddToPlan={() =>
                      setModalItem({
                        title: trip.destination,
                        city: trip.destination,
                        item_type: "place",
                        source: "liked",
                      })
                    }
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-20">
              <div className="w-16 h-16 rounded-full bg-rose-100 dark:bg-rose-500/10 flex items-center justify-center mb-4">
                <Heart className="w-7 h-7 text-rose-500 dark:text-rose-400" />
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 mb-2">
                Henuz begendigin bir seyahat yok
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xs">
                Seyahatlerim sayfasinda kartlardaki kalp butonuna tiklayarak seyahatleri buraya ekleyebilirsin.
              </p>
              <PrimaryButton onClick={() => router.push("/trips")}>
                Seyahatlerime Git
              </PrimaryButton>
            </div>
          )
        )}
      </div>

      {/* AddToPlan modal */}
      {modalItem && (
        <AddToPlanModal
          item={modalItem}
          onClose={() => setModalItem(null)}
        />
      )}
    </div>
  );
}
