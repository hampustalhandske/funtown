import type { House } from "../../../server/types.ts";
import { DRAW_MS } from "./lead-draw.ts";
import type { LeadSeats } from "./lead-places.ts";
import type { Picture } from "./trail.ts";

/**
 * How the whiteboard takes a new picture. A step forward draws on: the ink eases from the old share of the road to the new one
 * over `DRAW_MS`, the cap staying on the old stop, and a crown on the current stop with it, until the ink ends. While a lead of
 * the house is walking to the board to draw, the board keeps the picture it showed (`holdUntil`), so the ink is not laid
 * before the lead who draws it is there. A lead that asks, is stuck or has a draw waiting holds nothing: its draw is then a
 * gesture over a board that has already drawn. A step back, or a change that inks no more of the road, shows at once. Pure.
 */

/** The ink easing on: from share `from` to share `to` of the road, from `startedAt` (ms since 1970) for `DRAW_MS`. */
export type Ink = { from: number; to: number; startedAt: number };
/** What the board shows: the `picture` to paint and build the clay pieces from, and the `goal` it is heading for (the picture itself unless the ink is easing, when the cap, and a crown on the current stop, still stand on the old stop). */
export type Shown = { picture: Picture; goal: Picture; ink: Ink | null };

/** The share of the road `ink` has inked at `now`: eased in and out, `from` before its start and `to` after `DRAW_MS`. */
export function inkedAt(ink: Ink, now: number): number {
  const t = Math.min(1, Math.max(0, (now - ink.startedAt) / DRAW_MS));
  return ink.from + (ink.to - ink.from) * t * t * (3 - 2 * t);
}

/** Whether `now` is past the end of `ink`. */
const over = (ink: Ink, now: number): boolean => now >= ink.startedAt + DRAW_MS;

/**
 * Until when the board holds the picture it shows, or null when it does not: the time the first lead of `house` that is walking
 * to the board to draw gets there. A lead that asks or is stuck, or is in a draw already, holds nothing.
 */
export function holdUntil(seats: LeadSeats, house: House, now: number): number | null {
  const arrivals = house.leads.flatMap((lead) => {
    const draw = seats.get(lead.id)?.draw;
    return draw?.part === "to" ? [draw.drawAt] : [];
  });
  const first = Math.min(...arrivals);
  return arrivals.length === 0 || first <= now ? null : first;
}

/**
 * What the board shows at `now`, after `before` (null for a room just opened, which shows the picture as it is) once the house's
 * board is `target`, held until `hold` (`holdUntil`). The same picture changes nothing; a picture with no more of the road
 * inked (a step back, a new crown) shows at once, held or not; a held one waits; one with more of the road inked takes the ink
 * easing from the share shown now (the ink's own, while it runs), the cap on the old stop and a crown on the current stop
 * with it. An ink that is over leaves the picture as it is heading for.
 */
export function shownAfter(before: Shown | null, target: Picture, hold: number | null, now: number): Shown {
  if (!before) return { picture: target, goal: target, ink: null };
  const shown: Shown = before.ink && over(before.ink, now) ? { picture: before.goal, goal: before.goal, ink: null } : before;
  if (JSON.stringify(shown.goal) === JSON.stringify(target)) return shown;
  const from = shown.ink ? inkedAt(shown.ink, now) : shown.picture.inked;
  if (target.inked <= from) return { picture: target, goal: target, ink: null };
  if (hold !== null && hold > now) return shown;
  const { cap } = shown.picture;
  // The crown on the current stop stays with the cap while the ink draws, wherever the cap stands.
  const crowned = target.crown?.on === "stop" && cap.on === "stop" ? { ...target.crown, x: cap.x, y: cap.y } : target.crown;
  return { picture: { ...target, cap, crown: crowned }, goal: target, ink: { from, to: target.inked, startedAt: now } };
}
