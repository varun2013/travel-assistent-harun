"use client";

import { useEffect, useState, useCallback } from "react";
import { fetchUsdRates } from "@/lib/fx";

const POLL_INTERVAL_MS = 120_000; // 2 minutes

export default function FxTicker() {
  const [tryRate, setTryRate] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  const refresh = useCallback(async () => {
    try {
      const data = await fetchUsdRates();

      const raw = data?.rates?.TRY;
      const rate =
        typeof raw === "number"
          ? raw
          : typeof raw === "string"
            ? parseFloat(raw as string) || null
            : null;

      setTryRate(rate);
      setUpdatedAt(data?.fetchedAt ?? null);
      setStatus(rate != null ? "ok" : "error");
    } catch {
      setTryRate(null);
      setUpdatedAt(null);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  if (status === "loading") {
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
        Kur yükleniyor…
      </span>
    );
  }

  if (status === "error" || tryRate == null) {
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
        Kur alınamadı
      </span>
    );
  }

  const formatted = new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(tryRate);

  const timeLabel = (() => {
    if (!updatedAt) return null;
    try {
      const d = new Date(updatedAt);
      return d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return null;
    }
  })();

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
      <span>💱 1$ = {formatted}₺</span>
      {timeLabel && (
        <span className="text-[10px] text-slate-400 dark:text-slate-500">
          {timeLabel}
        </span>
      )}
    </span>
  );
}
