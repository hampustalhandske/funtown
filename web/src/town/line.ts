import type { Entry } from "../urgency.ts";
import { HEAD_AT } from "./court.ts";
import { castleSpot, CASTLE_TURN, HILL, TREAD } from "./hill.ts";
import type { Spot } from "./layout.ts";

/**
 * The line: the characters waiting with an ask, in urgency order. The head stands at the table with its slip laid before
 * you, the next at the stair head, the rest on every third tread down the left half of the grand stair (oldest highest),
 * and any more in short rows on the square at the stair's foot. Pure; places are worked out in the castle's frame (`hill.ts`).
 */

/** How a waiting character stands, from how long it has waited. */
export type Posture = "stand" | "tap" | "sit" | "asleep";
/** How a flag in the line shows: waved by the loud thing, or held up and still. */
export type LineFlag = "wave" | "still";
/** How a signal flag shows: in the line as `LineFlag`, or furled round its pole, carried home once answered. */
export type FlagMode = LineFlag | "furled";
/** A character's place in the line (0 is the head at the table), how it stands and how it holds its flag. */
export type InLine = { place: number; posture: Posture; flag: LineFlag };

/** From these waits a character taps its foot, sits down, and falls asleep. */
export const TAP_MS = 2 * 60_000;
export const SIT_MS = 10 * 60_000;
export const ASLEEP_MS = 30 * 60_000;

/** How a character waiting since `since` stands at `now`: standing under 2 minutes, tapping from 2, sitting from 10, asleep from 30. */
export function postureOf(since: number, now: number): Posture {
  const waited = now - since;
  return waited >= ASLEEP_MS ? "asleep" : waited >= SIT_MS ? "sit" : waited >= TAP_MS ? "tap" : "stand";
}

/** Where the line goes: the stair head's place, the tread places' `u` on the left half, and the foot rows on the square. */
const LINE = { headW: HILL.edge - 0.4, u: -0.58, every: 3, firstTread: 2 };
/**
 * The places on the square, in order, as [u, how far past the stair's foot]: short rows round the well, its benches and the
 * climbers' way to the stair, at least 0.9 apart and all on dry ground.
 */
const FOOT: [u: number, out: number][] = [
  [-0.55, 0.6], [-1.45, 0.6], [-2.35, 0.6], [-1.45, 1.5], [-1.45, 2.4],
  [-0.55, 3.3], [0.35, 3.3], [-1.45, 4.2], [-0.55, 4.2], [0.35, 4.2], [1.25, 4.2], [2.15, 4.2],
  [-1.45, 5.1], [-0.55, 5.1], [0.35, 5.1], [1.25, 5.1], [2.15, 5.1],
];
/** How many places the stair holds: every third tread from the third, down to the bottom one. */
const ON_STAIR = Math.floor((HILL.stair.steps - 1 - LINE.firstTread) / LINE.every) + 1;

/** The i-th place in the line: the table, the stair head, every third tread down the left half, then `FOOT` on the square. Anyone past its last place stands in the gaps between its places, from the first. */
export function linePlace(i: number): Spot {
  if (i === 0) return HEAD_AT;
  if (i === 1) return castleSpot(LINE.u, LINE.headW);
  const k = i - 2;
  if (k < ON_STAIR) return castleSpot(LINE.u, HILL.edge + TREAD * (LINE.firstTread + 0.5 + LINE.every * k));
  const r = k - ON_STAIR;
  const [u, out] = FOOT[r % FOOT.length];
  const between = 0.45 * Math.floor(r / FOOT.length);
  return castleSpot(u + between, HILL.stair.foot + out + between);
}
/** The line's places on the square, which stay clear of everyone who isn't in it. */
export const FOOT_PLACES: Spot[] = FOOT.map(([u, out]) => castleSpot(u, HILL.stair.foot + out));

/** Everyone in the line faces up the stair, toward the thrones. */
export const LINE_FACING = CASTLE_TURN + Math.PI;

/**
 * Lines up `members` (each keyed like the urgency list and waiting `since`) in the order of `waiting`, the urgency list; one
 * it doesn't know goes last, in the given order. Gives each its place and spot, its posture at `now`, and its flag: only the
 * head waves, and only while it is `loud`, the loud thing (`loudOf` in `fire.ts`); a head that waves always stands. A
 * session list that fails on its own keeps the urgency list, so a known ask stays loud.
 */
export function lineUp<M extends { key: string; since: number | undefined }>(members: M[], waiting: Pick<Entry, "key">[], loud: Pick<Entry, "key"> | null, now: number): (M & { line: InLine; at: Spot })[] {
  const order = new Map(waiting.map((w, i) => [w.key, i]));
  const rank = (key: string) => order.get(key) ?? waiting.length;
  return members
    .map((m, i) => ({ m, i }))
    .sort((a, b) => rank(a.m.key) - rank(b.m.key) || a.i - b.i)
    .map(({ m }, place) => {
      const flag: LineFlag = place === 0 && m.key === loud?.key ? "wave" : "still";
      const posture = flag === "wave" ? "stand" : postureOf(m.since ?? now, now);
      return { ...m, line: { place, posture, flag }, at: linePlace(place) };
    });
}
