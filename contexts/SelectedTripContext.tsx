"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";

const LS_KEY = "pathory_selected_trip";

type Ctx = {
  selectedTripId: string | null;
  setSelectedTripId: (id: string | null) => void;
};

const SelectedTripContext = createContext<Ctx>({
  selectedTripId: null,
  setSelectedTripId: () => {},
});

export function SelectedTripProvider({ children }: { children: ReactNode }) {
  const [selectedTripId, _setSelectedTripId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // On mount: read from localStorage (avoids hydration mismatch)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LS_KEY);
      if (stored && stored.length > 0) {
        // Ignore stale numeric-only values from before UUID migration
        if (/^\d+$/.test(stored)) {
          localStorage.removeItem(LS_KEY);
        } else {
          _setSelectedTripId(stored);
        }
      }
    } catch {
      // localStorage unavailable
    }
    setMounted(true);
  }, []);

  const setSelectedTripId = useCallback((id: string | null) => {
    _setSelectedTripId(id);
    try {
      if (id != null) {
        localStorage.setItem(LS_KEY, String(id));
      } else {
        localStorage.removeItem(LS_KEY);
      }
    } catch {
      // localStorage unavailable
    }
  }, []);

  // Don't render children until mounted to prevent hydration issues with localStorage
  // Actually, we do render — the selectedTripId just starts as null and gets set after mount
  void mounted;

  return (
    <SelectedTripContext.Provider value={{ selectedTripId, setSelectedTripId }}>
      {children}
    </SelectedTripContext.Provider>
  );
}

export function useSelectedTrip() {
  return useContext(SelectedTripContext);
}
