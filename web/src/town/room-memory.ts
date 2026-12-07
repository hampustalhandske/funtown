import { useEffect, useMemo, useRef, useState } from "react";
import type { House } from "../../../server/types.ts";
import { nextMoveAt, seatsAfter, type Seats } from "./interior.ts";
import { leadsAfter, nextLeadChange, type LeadSeats } from "./lead-places.ts";

/**
 * What a room remembers while it shows: its workers' seats and its leads' places. Each is worked out by a pure function of the
 * house and what it remembered (`seatsAfter`, `leadsAfter`), kept from one state to the next while the same house is shown,
 * and worked out afresh when another is (everyone at once in their places). The room renders again when the next waiting
 * move comes due.
 */
function useKept<T extends ReadonlyMap<string, unknown>>(
  house: House | undefined,
  after: (before: T, house: House, now: number) => T,
  nextAt: (kept: T, house: House, now: number) => number,
): T {
  const kept = useRef<{ cwd?: string; value: T }>({ value: new Map() as unknown as T });
  const [tick, redraw] = useState(0);
  // `tick` is the clock reaching a waiting move.
  const value = useMemo(
    () => (house ? after(kept.current.cwd === house.cwd ? kept.current.value : (new Map() as unknown as T), house, Date.now()) : (new Map() as unknown as T)),
    // `after` is a module function, which never changes.
    [house, tick],
  );
  kept.current = { cwd: house?.cwd, value };
  const due = house ? nextAt(value, house, Date.now()) : Infinity;
  useEffect(() => {
    if (due === Infinity) return;
    const timer = setTimeout(() => redraw((n) => n + 1), due - Date.now());
    return () => clearTimeout(timer);
  }, [due, tick]);
  return value;
}

/** The seats of `house`'s room (`seatsAfter`), kept while the same house is shown. */
export const useSeats = (house: House | undefined): Seats => useKept(house, seatsAfter, nextMoveAt);

/** The places of `house`'s leads in its room (`leadsAfter`), kept while the same house is shown. */
export const useLeads = (house: House | undefined): LeadSeats => useKept(house, leadsAfter, nextLeadChange);
