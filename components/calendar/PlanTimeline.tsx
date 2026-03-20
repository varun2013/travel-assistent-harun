"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface PlannedDay {
  date: string; // ISO  YYYY-MM-DD
  hint: string; // "Mersin • 3 etkinlik • Dengeli tempo"
}

interface PlanTimelineProps {
  startDate: string;
  endDate: string;
  plannedDays: PlannedDay[];
  onSelect: (date: string) => void;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toISO(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function addDays(iso: string, n: number) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Build array of ISO date strings from start to end inclusive. */
function buildDateRange(start: string, end: string): string[] {
  const dates: string[] = [];
  const cur = parseISO(start);
  const last = parseISO(end);
  while (cur <= last) {
    dates.push(toISO(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

const MONTHS_TR = [
  "Oca", "Şub", "Mar", "Nis", "May", "Haz",
  "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
];

const DAYS_TR = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

function formatDayLabel(iso: string) {
  const d = parseISO(iso);
  return {
    dayNum: d.getDate(),
    monthLabel: MONTHS_TR[d.getMonth()],
    dayName: DAYS_TR[d.getDay()],
  };
}

/* ------------------------------------------------------------------ */
/*  Tooltip                                                            */
/* ------------------------------------------------------------------ */

function Tooltip({ text, visible }: { text: string; visible: boolean }) {
  return (
    <div
      className={[
        "absolute -top-12 left-1/2 -translate-x-1/2 z-30",
        "whitespace-nowrap rounded-lg px-3.5 py-2",
        "bg-slate-900 dark:bg-slate-800",
        "text-[11px] font-medium text-slate-100 tracking-wide",
        "shadow-xl shadow-slate-900/20 dark:shadow-black/30",
        "pointer-events-none transition-all duration-180",
        visible
          ? "opacity-100 translate-y-0"
          : "opacity-0 translate-y-1.5",
      ].join(" ")}
    >
      {text}
      <div className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-2 h-2 rotate-45 bg-slate-900 dark:bg-slate-800" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Day Card                                                           */
/* ------------------------------------------------------------------ */

function DayCard({
  iso,
  isPlanned,
  isSelected,
  isToday,
  isPeek,
  hint,
  onSelect,
}: {
  iso: string;
  isPlanned: boolean;
  isSelected: boolean;
  isToday: boolean;
  isPeek: boolean;
  hint: string | undefined;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { dayNum, monthLabel, dayName } = formatDayLabel(iso);

  // Peek card: faded/blurred left-edge preview
  if (isPeek) {
    return (
      <div className="relative flex-none flex flex-col items-center justify-center w-[52px] sm:w-[60px] h-[112px] sm:h-[128px] rounded-l-none rounded-r-[14px] opacity-40 blur-[0.5px] select-none pointer-events-none">
        <span className="text-[9px] font-medium text-slate-400 dark:text-slate-600 uppercase tracking-wider">
          {dayName}
        </span>
        <span className="text-xl font-bold text-slate-300 dark:text-slate-600 leading-none mt-0.5">
          {dayNum}
        </span>
        <span className="text-[9px] text-slate-300 dark:text-slate-600 mt-0.5">
          {monthLabel}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={[
        "relative flex-none flex flex-col items-center justify-center",
        "w-[96px] h-[112px] sm:w-[112px] sm:h-[128px]",
        "rounded-[14px] border transition-all duration-180 select-none",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40",
        // Selected + planned
        isSelected && isPlanned
          ? "border-amber-400/80 bg-amber-50/60 dark:bg-amber-500/8 shadow-lg shadow-amber-100/40 dark:shadow-amber-900/20 scale-[1.05]"
          // Selected only
          : isSelected
            ? "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800/90 shadow-lg shadow-slate-200/50 dark:shadow-black/20 scale-[1.05]"
            // Planned — hover scale
            : isPlanned
              ? [
                  "border-amber-200/70 dark:border-amber-600/25",
                  "bg-gradient-to-b from-amber-50/40 to-white dark:from-amber-500/5 dark:to-slate-900/60",
                  "hover:scale-[1.05] hover:shadow-lg hover:shadow-amber-100/30 dark:hover:shadow-amber-900/15",
                  "hover:border-amber-300/80 dark:hover:border-amber-500/40",
                ].join(" ")
              // Default
              : [
                  "border-slate-150 dark:border-slate-800/80",
                  "bg-gradient-to-b from-white to-slate-50/80 dark:from-slate-900/50 dark:to-slate-900/30",
                  "hover:border-slate-250 dark:hover:border-slate-700 hover:shadow-sm",
                ].join(" "),
      ].join(" ")}
    >
      {/* Plan indicator dot */}
      {isPlanned && (
        <span className="absolute top-2 right-2 w-[6px] h-[6px] rounded-full bg-amber-400/90 dark:bg-amber-500/80 ring-2 ring-white dark:ring-slate-900" />
      )}

      {/* Tooltip */}
      {isPlanned && hint && <Tooltip text={hint} visible={hovered && !isSelected} />}

      {/* Day name */}
      <span className="text-[9px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-[0.08em]">
        {dayName}
      </span>

      {/* Day number */}
      <span
        className={[
          "text-[22px] sm:text-[26px] font-extrabold leading-none mt-1 tracking-tight",
          isToday
            ? "text-emerald-600 dark:text-emerald-400"
            : isSelected
              ? "text-slate-900 dark:text-white"
              : isPlanned
                ? "text-slate-800 dark:text-slate-100"
                : "text-slate-600 dark:text-slate-400",
        ].join(" ")}
      >
        {dayNum}
      </span>

      {/* Month label */}
      <span className="text-[9px] font-medium text-slate-350 dark:text-slate-550 mt-0.5 tracking-wide">
        {monthLabel}
      </span>

      {/* Empty state */}
      {!isPlanned && !isSelected && (
        <span className="text-[7px] text-slate-300 dark:text-slate-700 mt-1.5 leading-tight text-center px-1 font-medium">
          Plan yok
        </span>
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  PlanTimeline                                                       */
/* ------------------------------------------------------------------ */

const INITIAL_DAYS = 180;
const EXTEND_DAYS = 90;
const EXTEND_THRESHOLD = 300; // px from right edge

export default function PlanTimeline({
  startDate,
  endDate: _endDate,
  plannedDays,
  onSelect,
}: PlanTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [selectedDate, setSelectedDate] = useState(startDate);

  // Peek day: 1 day before start
  const peekDate = useMemo(() => addDays(startDate, -1), [startDate]);

  // Extended end: at least INITIAL_DAYS forward from start
  const minEnd = useMemo(
    () => addDays(startDate, INITIAL_DAYS),
    [startDate],
  );
  const [extendedEnd, setExtendedEnd] = useState(() =>
    _endDate > minEnd ? _endDate : minEnd,
  );

  // Update if props change
  useEffect(() => {
    const target = _endDate > minEnd ? _endDate : minEnd;
    setExtendedEnd((prev) => (target > prev ? target : prev));
  }, [_endDate, minEnd]);

  // Planned lookup
  const { plannedSet, hintMap } = useMemo(() => {
    const s = new Set<string>();
    const m = new Map<string, string>();
    for (const pd of plannedDays) {
      s.add(pd.date);
      m.set(pd.date, pd.hint);
    }
    return { plannedSet: s, hintMap: m };
  }, [plannedDays]);

  const dates = useMemo(
    () => buildDateRange(startDate, extendedEnd),
    [startDate, extendedEnd],
  );

  const todayKey = useMemo(() => toISO(new Date()), []);

  const handleSelect = useCallback(
    (iso: string) => {
      setSelectedDate(iso);
      onSelect(iso);
    },
    [onSelect],
  );

  /* -------------------------------------------------------------- */
  /*  Lazy extend on scroll near end                                 */
  /* -------------------------------------------------------------- */

  const onScrollCheck = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const remaining = el.scrollWidth - el.scrollLeft - el.clientWidth;
    if (remaining < EXTEND_THRESHOLD) {
      setExtendedEnd((prev) => addDays(prev, EXTEND_DAYS));
    }
  }, []);

  /* -------------------------------------------------------------- */
  /*  Pointer-drag scrolling with inertia                            */
  /* -------------------------------------------------------------- */

  const isDragging = useRef(false);
  const dragStartX = useRef(0);
  const scrollStartLeft = useRef(0);
  const hasDragged = useRef(false);
  const velocity = useRef(0);
  const lastX = useRef(0);
  const lastTime = useRef(0);
  const rafId = useRef(0);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const el = scrollRef.current;
    if (!el) return;
    isDragging.current = true;
    hasDragged.current = false;
    dragStartX.current = e.clientX;
    scrollStartLeft.current = el.scrollLeft;
    velocity.current = 0;
    lastX.current = e.clientX;
    lastTime.current = Date.now();
    cancelAnimationFrame(rafId.current);
    el.style.cursor = "grabbing";
    el.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging.current) return;
      const el = scrollRef.current;
      if (!el) return;

      const dx = e.clientX - dragStartX.current;
      if (Math.abs(dx) > 3) hasDragged.current = true;

      el.scrollLeft = scrollStartLeft.current - dx;

      // Velocity tracking
      const now = Date.now();
      const dt = now - lastTime.current;
      if (dt > 0) {
        velocity.current = (e.clientX - lastX.current) / dt;
      }
      lastX.current = e.clientX;
      lastTime.current = now;

      onScrollCheck();
    },
    [onScrollCheck],
  );

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDragging.current) return;
    isDragging.current = false;
    const el = scrollRef.current;
    if (!el) return;
    el.style.cursor = "";
    el.releasePointerCapture(e.pointerId);

    // Inertial coast — amplified for natural feel
    let v = velocity.current * 20;
    const coast = () => {
      if (Math.abs(v) < 0.4) return;
      el.scrollLeft -= v;
      v *= 0.94; // lighter friction = longer glide
      rafId.current = requestAnimationFrame(coast);
    };
    coast();
  }, []);

  const guardClick = useCallback(
    (iso: string) => {
      if (hasDragged.current) return;
      handleSelect(iso);
    },
    [handleSelect],
  );

  // Also check lazy extend on native scroll (touch devices)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = () => onScrollCheck();
    el.addEventListener("scroll", handler, { passive: true });
    return () => el.removeEventListener("scroll", handler);
  }, [onScrollCheck]);

  useEffect(() => {
    return () => cancelAnimationFrame(rafId.current);
  }, []);

  /* -------------------------------------------------------------- */
  /*  Render                                                         */
  /* -------------------------------------------------------------- */

  return (
    <div className="w-full">
      <div
        ref={scrollRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={[
          "flex gap-2.5 sm:gap-3 overflow-x-auto py-2 px-1",
          "touch-pan-x",
          "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden",
          "cursor-grab",
        ].join(" ")}
      >
        {/* Peek card — previous day, faded at left edge */}
        <DayCard
          key={peekDate}
          iso={peekDate}
          isPlanned={false}
          isSelected={false}
          isToday={false}
          isPeek
          hint={undefined}
          onSelect={() => {}}
        />

        {/* Timeline days */}
        {dates.map((iso) => (
          <DayCard
            key={iso}
            iso={iso}
            isPlanned={plannedSet.has(iso)}
            isSelected={iso === selectedDate}
            isToday={iso === todayKey}
            isPeek={false}
            hint={hintMap.get(iso)}
            onSelect={() => guardClick(iso)}
          />
        ))}
      </div>
    </div>
  );
}
