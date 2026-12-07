import { useEffect, useMemo, useRef, useState } from "react";
import type { House } from "../../../server/types.ts";
import { holdUntil, shownAfter, type Ink, type Shown } from "./board-draw.ts";
import { nextMoveAt, seatsAfter, type Seats } from "./interior.ts";
import { DRAW_MS } from "./lead-draw.ts";
import { leadsAfter, nextLeadChange, type LeadSeats } from "./lead-places.ts";
import type { Board, Picture } from "./trail.ts";

/**
 * What a room remembers while it shows: its workers' seats, its leads' places and what its board shows. Each is worked out
 * by a pure function of what it remembered and the inputs (`after`: `seatsAfter`, `leadsAfter`, `shownAfter`), kept from one
 * state to the next while the same house (`cwd`) is shown, and worked out afresh (`before` undefined) when another is. The
 * room renders again when the next change comes due (`due`, a time in ms since 1970, or Infinity).
 */
function useKept<T, In extends unknown[]>(
  cwd: string | undefined,
  inputs: In,
  after: (before: T | undefined, now: number, ...inputs: In) => T,
  due: (kept: T, now: number, ...inputs: In) => number,
): T {
  const kept = useRef<{ cwd?: string; value?: T }>({});
  const [tick, redraw] = useState(0);
  // `tick` is the clock reaching a change.
  const value = useMemo(
    () => after(kept.current.cwd === cwd ? kept.current.value : undefined, Date.now(), ...inputs),
    // `after` is a module function, which never changes.
    [cwd, tick, ...inputs],
  );
  kept.current = { cwd, value };
  const next = due(value, Date.now(), ...inputs);
  useEffect(() => {
    if (next === Infinity) return;
    // A millisecond past, so the clock has certainly reached it.
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, next - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [next, tick]);
  return value;
}

/** The seats of `house`'s room (`seatsAfter`), kept while the same house is shown. */
export const useSeats = (house: House | undefined): Seats =>
  useKept<Seats, [House | undefined]>(house?.cwd, [house], (before, now, h) => (h ? seatsAfter(before ?? new Map(), h, now) : new Map()), (seats, now, h) => (h ? nextMoveAt(seats, h, now) : Infinity));

/** The places of `house`'s leads in its room (`leadsAfter`), kept while the same house is shown. */
export const useLeads = (house: House | undefined): LeadSeats =>
  useKept<LeadSeats, [House | undefined]>(house?.cwd, [house], (before, now, h) => (h ? leadsAfter(before ?? new Map(), h, now) : new Map()), (seats, now, h) => (h ? nextLeadChange(seats, h, now) : Infinity));

/**
 * What the board shows of `board`, the house's board as it is (`shownAfter`): the picture it showed before while a lead of the
 * house walks to the board to draw (`holdUntil`), then the new one with its ink easing on over `DRAW_MS` (`ink`), and the
 * picture itself after. Its words are always the new ones. Kept while the same house is shown; a room just opened shows the
 * board as it is. The room renders again when the hold ends and when the ink does. Undefined with no `board`.
 */
export function useShown(board: Board | undefined, house: House | undefined, leads: LeadSeats): { board: Board; ink: Ink | null } | undefined {
  const { words, ...picture } = board ?? ({} as Board);
  const shown = useKept<Shown | null, [Picture | undefined, House | undefined, LeadSeats]>(
    house?.cwd,
    [board && picture, house, leads],
    (before, now, p, h, l) => (p ? shownAfter(before ?? null, p, h ? holdUntil(l, h, now) : null, now) : null),
    (kept, now, _p, h, l) => Math.min((h && holdUntil(l, h, now)) ?? Infinity, kept?.ink ? kept.ink.startedAt + DRAW_MS : Infinity),
  );
  return useMemo(() => (shown ? { board: { ...shown.picture, words }, ink: shown.ink } : undefined), [shown, words]);
}
