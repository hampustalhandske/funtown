import type { House } from "../../../server/types.ts";
import { DRAW_MS } from "./lead-draw.ts";
import type { LeadSeats } from "./lead-places.ts";
import type { Picture } from "./trail.ts";

/**
 * How the whiteboard takes a new picture. A step forward draws on: the ink eases from the old share of the road to the new one
 * over `DRAW_MS`, the cap staying on the old stop until the ink ends. While a lead of the house has a draw due or is walking to
 * the board, the board keeps the picture it showed (`holdUntil`), so the ink is not laid before the lead who draws it is
 * there. A step back, or a change that inks no more of the road, shows at once. Pure.
 */

/** The ink easing on: from share `from` to share `to` of the road, from `startedAt` (ms since 1970) for `DRAW_MS`. */
export type Ink = { from: number; to: number; startedAt: number };
/** What the board shows: the `picture` to paint and build the clay pieces from, and the `goal` it is heading for (the picture itself unless the ink is easing, when the cap still stands on the old stop). */
export type Shown = { picture: Picture; goal: Picture; ink: Ink | null };

/** The share of the road inked `now` by an ink from `from` to `to` starting at `startedAt`: eased in and out, `from` before the start and `to` after `DRAW_MS`. */
export function inkedAt(from: number, to: number, startedAt: number, now: number): number {
  const t = Math.min(1, Math.max(0, (now - startedAt) / DRAW_MS));
  return from + (to - from) * t * t * (3 - 2 * t);
}

/** Whether `now` is past the end of `ink`. */
const over = (ink: Ink, now: number): boolean => now >= ink.startedAt + DRAW_MS;

/**
 * Until when the board holds the picture it shows, or null when it does not: the first time a lead of `house` reaches the board
 * to draw, and without an end (Infinity) while a lead has a draw it cannot start yet (it asks, or is stuck) or one more waiting
 * for the draw it is in.
 */
export function holdUntil(seats: LeadSeats, house: House, now: number): number | null {
  const holds = house.leads.flatMap((lead) => {
    const seat = seats.get(lead.id);
    if (!seat) return [];
    if (seat.draw?.part === "to") return [seat.draw.drawAt];
    const due = seat.queued || (lead.phase !== undefined && lead.phase.phase !== seat.phase);
    return due ? [Infinity] : [];
  });
  const first = Math.min(...holds);
  return holds.length === 0 || first <= now ? null : first;
}

/**
 * What the board shows at `now`, after `before` (null for a room just opened, which shows the picture as it is) once the house's
 * board is `target`, held until `hold` (`holdUntil`). The same picture changes nothing; a held one waits; one with more of the
 * road inked takes the ink easing from the share shown now (the ink's own, while it runs), the cap on the old stop, and a
 * picture with no more of the road inked (a step back, a new crown) shows at once. An ink that is over leaves the picture
 * as it is heading for.
 */
export function shownAfter(before: Shown | null, target: Picture, hold: number | null, now: number): Shown {
  if (!before) return { picture: target, goal: target, ink: null };
  const shown: Shown = before.ink && over(before.ink, now) ? { picture: before.goal, goal: before.goal, ink: null } : before;
  if (JSON.stringify(shown.goal) === JSON.stringify(target)) return shown;
  if (hold !== null && hold > now) return shown;
  const from = shown.ink ? inkedAt(shown.ink.from, shown.ink.to, shown.ink.startedAt, now) : shown.picture.inked;
  if (target.inked <= from) return { picture: target, goal: target, ink: null };
  return { picture: { ...target, cap: shown.picture.cap }, goal: target, ink: { from, to: target.inked, startedAt: now } };
}
