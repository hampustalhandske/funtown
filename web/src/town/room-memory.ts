import { useEffect, useMemo, useRef, useState } from "react";
import type { House } from "../../../server/types.ts";
import { holdUntil, shownAfter, type Ink, type Shown } from "./board-draw.ts";
import { nextMoveAt, seatsAfter, type Seats } from "./interior.ts";
import { DRAW_MS, leadsAfter, nextLeadChange, type LeadSeats } from "./lead-places.ts";
import type { Board } from "./trail.ts";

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

/**
 * What the board shows of `board`, the house's board as it is (`shownAfter`): the picture it showed before while a lead of the
 * house walks to the board to draw (`holdUntil`), then the new one with its ink easing on over `DRAW_MS` (`ink`), and the
 * picture itself after. Its words are always the new ones. Kept while the same house is shown; a room just opened shows the
 * board as it is. The room renders again when the hold ends and when the ink does. Undefined with no `board`.
 */
export function useShown(board: Board | undefined, house: House | undefined, leads: LeadSeats): { board: Board; ink: Ink | null } | undefined {
  const kept = useRef<{ cwd?: string; shown: Shown | null }>({ shown: null });
  const [, redraw] = useState(0);
  const now = Date.now();
  const hold = house ? holdUntil(leads, house, now) : null;
  const { words, ...picture } = board ?? ({} as Board);
  const shown = board ? shownAfter(kept.current.cwd === house?.cwd ? kept.current.shown : null, picture, hold, now) : null;
  kept.current = { cwd: house?.cwd, shown };
  const next = Math.min(hold ?? Infinity, shown?.ink ? shown.ink.startedAt + DRAW_MS : Infinity);
  useEffect(() => {
    if (next === Infinity) return;
    // A millisecond past, so the clock has certainly reached it.
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, next - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [next]);
  return useMemo(() => (shown ? { board: { ...shown.picture, words }, ink: shown.ink } : undefined), [shown, words]);
}
