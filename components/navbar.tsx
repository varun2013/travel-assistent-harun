"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Settings } from "lucide-react";
import WeatherNow from "@/components/WeatherNow";
import FxTicker from "@/components/FxTicker";
import { supabase } from "@/lib/supabaseClient";

type Session = {
  email?: string;
  loggedIn?: boolean;
};

type SessionState = "checking" | "guest" | "auth";

export default function Navbar() {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [isScrolled, setIsScrolled] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const HIDE_UTILS_ON = ["/", "/trips", "/new-trip", "/explore", "/login", "/signup", "/settings", "/ayarlar", "/saved", "/liked"];
  const showUtilities =
    !HIDE_UTILS_ON.includes(pathname) &&
    !pathname.startsWith("/trips/") &&
    !pathname.startsWith("/settings/") &&
    !pathname.startsWith("/ayarlar/");

  // Re-read localStorage on every route change so auth UI stays in sync
  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const raw = window.localStorage.getItem("travelmind_session");
      if (!raw) {
        setSession(null);
        setSessionState("guest");
        return;
      }

      const parsed = JSON.parse(raw) as Session;
      setSession(parsed);
      if (parsed?.loggedIn) {
        setSessionState("auth");
      } else {
        setSessionState("guest");
      }
    } catch {
      setSession(null);
      setSessionState("guest");
    }
  }, [pathname]);

  // Subscribe to Supabase auth state changes for instant updates
  useEffect(() => {
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, sbSession) => {
      if (sbSession?.user) {
        setSession({ email: sbSession.user.email ?? undefined, loggedIn: true });
        setSessionState("auth");
      } else {
        setSession(null);
        setSessionState("guest");
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleLogout = async () => {
    if (supabase) {
      try { await supabase.auth.signOut(); } catch {}
    }
    if (typeof window !== "undefined") {
      try { window.localStorage.removeItem("travelmind_session"); } catch {}
    }
    setSession(null);
    setSessionState("guest");
    router.push("/");
    router.refresh();
  };

  const chipClass =
    "rounded-full bg-white/50 dark:bg-slate-800/50 border border-white/50 dark:border-slate-700 px-3 py-1 shadow-sm";

  return (
    <header
      className={[
        "sticky top-0 z-50 border-b transition-[background-color,backdrop-filter,box-shadow,border-color] duration-200 ease-out",
        isScrolled
          ? "border-amber-300/20 dark:border-slate-700 bg-gradient-to-r from-amber-50/60 via-orange-50/50 to-amber-50/60 dark:from-slate-950/70 dark:via-slate-900/70 dark:to-slate-950/70 backdrop-blur-xl shadow-[0_6px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.3)]"
          : "border-amber-200/30 dark:border-slate-800 bg-gradient-to-r from-amber-50/80 via-orange-50/70 to-amber-50/80 dark:from-slate-950/80 dark:via-slate-900/80 dark:to-slate-950/80 backdrop-blur-md shadow-[0_4px_20px_rgba(212,175,55,0.1)] dark:shadow-none",
      ].join(" ")}
    >
      {/* Main nav */}
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        {/* Left: logo */}
        <div className="flex items-center">
          <Link
            href="/"
            className="text-lg font-bold tracking-wide text-slate-800 dark:text-slate-50 hover:text-amber-700 dark:hover:text-amber-300 transition-colors duration-200"
          >
            Pathory
          </Link>
        </div>

        {/* Right: auth buttons + settings */}
        <div className="flex items-center gap-3">
          {sessionState === "checking" && (
            <div className="h-9 w-40 rounded-full bg-amber-200/40 dark:bg-slate-800/70 animate-pulse" />
          )}

          {sessionState === "guest" && (
            <>
              <Link
                href="/login"
                className="rounded-full px-5 py-2 text-sm font-medium border border-amber-200/60 dark:border-slate-600 bg-white/50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Giriş Yap
              </Link>
              <Link
                href="/signup"
                className="rounded-full px-5 py-2 text-sm font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Hemen Başla
              </Link>
            </>
          )}

          {sessionState === "auth" && (
            <>
              <Link
                href="/trips"
                className="rounded-full px-5 py-2 text-sm font-medium border border-amber-200/60 dark:border-slate-600 bg-white/50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Seyahatlerim
              </Link>
              <Link
                href="/explore"
                className="rounded-full px-5 py-2 text-sm font-medium border border-amber-200/60 dark:border-slate-600 bg-white/50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Kesfet
              </Link>
              <Link
                href="/saved"
                className="rounded-full px-5 py-2 text-sm font-medium border border-amber-200/60 dark:border-slate-600 bg-white/50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Kaydedilenler
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full px-5 py-2 text-sm font-medium border border-amber-200/60 dark:border-slate-600 bg-white/50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
              >
                Çıkış Yap
              </button>
            </>
          )}

          <Link
            href="/settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-amber-200/60 dark:border-slate-600 bg-white/40 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-50 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] transition-all duration-200"
            aria-label="Ayarlar"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </nav>

      {/* Utility bar — Weather + FX as compact chips (hidden on homepage) */}
      {showUtilities && (
        <div className="border-t border-amber-200/20 dark:border-slate-800">
          <div className="mx-auto max-w-6xl px-6 py-1.5 flex items-center gap-3 overflow-x-auto">
            <div className={chipClass}>
              <WeatherNow />
            </div>
            <div className={chipClass}>
              <FxTicker />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
