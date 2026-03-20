"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { authedFetch, AuthError } from "@/lib/api/authedFetch";
import type { ItineraryItem, GroupedDay } from "@/lib/dateUtils";

/* ------------------------------------------------------------------ */
/*  Shared helpers                                                     */
/* ------------------------------------------------------------------ */

/** Sort items within a day: start_time asc, nulls last */
function sortItems(items: ItineraryItem[]): ItineraryItem[] {
  return [...items].sort((a, b) => {
    const aTime = a.start_time ?? "\uffff";
    const bTime = b.start_time ?? "\uffff";
    if (aTime < bTime) return -1;
    if (aTime > bTime) return 1;
    return 0;
  });
}

/** Group flat items by day_date, sorted by day asc */
function groupByDay(items: ItineraryItem[]): GroupedDay[] {
  const map = new Map<string, ItineraryItem[]>();

  for (const item of items) {
    const existing = map.get(item.day_date);
    if (existing) {
      existing.push(item);
    } else {
      map.set(item.day_date, [item]);
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, dayItems]) => ({
      day,
      items: sortItems(dayItems),
    }));
}

/* ------------------------------------------------------------------ */
/*  useItinerary — fetches ALL items for a trip                        */
/* ------------------------------------------------------------------ */

type UseItineraryReturn = {
  data: ItineraryItem[];
  groupedByDay: GroupedDay[];
  /** Set of YYYY-MM-DD strings that have at least one item */
  daysWithItems: Set<string>;
  loading: boolean;
  error: string | null;
  refetch: () => void;
};

export function useItinerary(tripId: string | null): UseItineraryReturn {
  const [data, setData] = useState<ItineraryItem[]>([]);
  const [groupedByDay, setGroupedByDay] = useState<GroupedDay[]>([]);
  const [daysWithItems, setDaysWithItems] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevTripIdRef = useRef<string | null>(null);

  const fetchItems = useCallback(async () => {
    if (!tripId) {
      setData([]);
      setGroupedByDay([]);
      setDaysWithItems(new Set());
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await authedFetch(`/api/itinerary?tripId=${tripId}`);
      const json = await res.json();

      if (res.status === 401) {
        setError("Giriş yapmalısın.");
        setData([]);
        setGroupedByDay([]);
        setDaysWithItems(new Set());
        return;
      }

      if (!res.ok || !json.ok) {
        setError(json.error ?? "Veriler yüklenirken hata oluştu.");
        setData([]);
        setGroupedByDay([]);
        setDaysWithItems(new Set());
        return;
      }

      const items: ItineraryItem[] = json.items ?? [];
      const grouped = groupByDay(items);
      setData(items);
      setGroupedByDay(grouped);
      setDaysWithItems(new Set(grouped.map((g) => g.day)));
    } catch (err) {
      if (err instanceof AuthError) {
        setError("Giriş yapmalısın.");
      } else {
        setError("Bağlantı sorunu — tekrar dene.");
      }
      setData([]);
      setGroupedByDay([]);
      setDaysWithItems(new Set());
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    if (tripId !== prevTripIdRef.current) {
      prevTripIdRef.current = tripId;
      fetchItems();
    }
  }, [tripId, fetchItems]);

  const refetch = useCallback(() => {
    fetchItems();
  }, [fetchItems]);

  return { data, groupedByDay, daysWithItems, loading, error, refetch };
}

/* ------------------------------------------------------------------ */
/*  useItineraryDay — fetches items for a single day                   */
/* ------------------------------------------------------------------ */

type UseItineraryDayReturn = {
  items: ItineraryItem[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
};

export function useItineraryDay(
  tripId: string | null,
  day: string | null
): UseItineraryDayReturn {
  const [items, setItems] = useState<ItineraryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevKeyRef = useRef<string>("");

  const fetchDay = useCallback(async () => {
    if (!tripId || !day) {
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await authedFetch(
        `/api/itinerary?tripId=${tripId}&day=${day}`
      );
      const json = await res.json();

      if (res.status === 401) {
        setError("Giriş yapmalısın.");
        setItems([]);
        return;
      }

      if (!res.ok || !json.ok) {
        setError(json.error ?? "Veriler yüklenirken hata oluştu.");
        setItems([]);
        return;
      }

      setItems(sortItems(json.items ?? []));
    } catch (err) {
      if (err instanceof AuthError) {
        setError("Giriş yapmalısın.");
      } else {
        setError("Bağlantı sorunu — tekrar dene.");
      }
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [tripId, day]);

  useEffect(() => {
    const key = `${tripId}|${day}`;
    if (key !== prevKeyRef.current) {
      prevKeyRef.current = key;
      fetchDay();
    }
  }, [tripId, day, fetchDay]);

  const refetch = useCallback(() => {
    fetchDay();
  }, [fetchDay]);

  return { items, loading, error, refetch };
}
