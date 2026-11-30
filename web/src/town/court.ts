import type { Town } from "../../../server/types.ts";
import { castleSpot } from "./hill.ts";

/**
 * The forecourt's furniture and the two people who sit at it. Places are in the castle's own frame (see `hill.ts`): `u`
 * across, right as seen from the village, and `w` forward, toward the village; the castle is at w = 0 and the stair arrives at
 * `HILL.edge`. Every number is here so it can be tuned in one place.
 */

/** The stone table in front of the thrones: the middle of its top at `w`, its half-length across, its depth and its height. */
export const TABLE = { u: 0, w: 3.85, half: 1.75, depth: 1.0, top: 0.98 } as const;
/** The head of the line stands here, in front of your throne, with room between it and the table's near edge. */
export const HEAD = { u: -0.62, w: 4.95 } as const;
/** The platform both thrones stand on, and how high it is. */
export const DAIS = { u: 0.04, w: 2.8, across: 3.0, depth: 1.1, height: 0.12 } as const;
/** Your throne (the tall square one, on the left) and the Queen's (lower and round, on your right): where each stands and its turn from facing the village. */
export const YOUR_THRONE = { u: -0.62, w: 2.85, yaw: 0 } as const;
export const QUEEN_SEAT = { u: 0.7, w: 2.88, yaw: -0.05 } as const;
/** How high above the plateau a person's hips sit on a throne's cushion. */
export const SEAT_TOP = 0.79;
/**
 * The pile of parcels on the flagstones beside the Queen's seat, on its right: where the first one lies, how far the second is
 * from it (`step`, to the right), how many lie on the flagstones (`columns`) and how high each parcel stands, which is how
 * far the next one up is lifted (`rise`). Where a lead stands to lay one is `PILE.drop` toward the village from the first.
 */
export const PILE = { u: 2.35, w: 3.0, step: 0.7, columns: 2, rise: 0.4, drop: 1.15 } as const;
/** The steward's subagents work in a small yard beside the castle: on the plateau's left, in front of the castle's side and clear of the table. Its first place and the gap between places; rows of three step toward the village. */
export const YARD = { u: -4.2, w: 2.3, gap: 0.9 } as const;

/** Where the head of the line stands. */
export const HEAD_AT = castleSpot(HEAD.u, HEAD.w);
/** Where a lead stands to lay a parcel on the pile: before its first two places, out of the way of the line's head. */
export const PILE_DROP = castleSpot(PILE.u + PILE.step / 2, PILE.w + PILE.drop);
export const YOUR_THRONE_AT = castleSpot(YOUR_THRONE.u, YOUR_THRONE.w);
export const QUEEN_SEAT_AT = castleSpot(QUEEN_SEAT.u, QUEEN_SEAT.w);
export const YARD_AT = castleSpot(YARD.u, YARD.w);
/** The k-th place in the steward's yard: rows of three, each row nearer the village than the last. */
export const yardSpot = (k: number) => castleSpot(YARD.u + YARD.gap * (k % 3), YARD.w + YARD.gap * Math.floor(k / 3));

/**
 * The k-th parcel's place on the pile: the first `PILE.columns` lie on the flagstones side by side, each
 * next one lies on the one `columns` below it, `PILE.rise` higher. A place never depends on how many parcels there are, so
 * a pile that grows moves nothing already on it. `lift` is the height above the flagstones.
 */
export const pileSpot = (k: number) => ({ ...castleSpot(PILE.u + PILE.step * (k % PILE.columns), PILE.w), lift: PILE.rise * Math.floor(k / PILE.columns) });

/** What the Queen is doing: sitting still, writing the user's word, reading a parcel, or done with a word that waits on a slip. */
export type QueenState = "idle" | "asked" | "busy" | "ready";

/**
 * The Queen's state and whose slip carries her note. `steward` is the id of the steward's lead or undefined when none is
 * listed (then she sits `idle` with no note). Her state is `asked` while any card's word is queued or writing; else `busy`
 * while the steward works; else `ready` while a card's word is ready; else `idle`. Her note lies on a slip whenever a card's
 * word is ready, whatever her state: on that card's character's (the subagent that asked, else its lead; the oldest card
 * when several are ready).
 */
export function queenOf(town: Town, steward: string | undefined): { state: QueenState; note: string | null } {
  if (steward === undefined) return { state: "idle", note: null };
  const ready = town.cards.find((c) => c.word?.state === "ready");
  const writing = town.cards.some((c) => c.word?.state === "queued" || c.word?.state === "writing");
  const working = town.houses.some((h) => h.leads.some((l) => l.id === steward && l.stage === "working"));
  return { state: writing ? "asked" : working ? "busy" : ready ? "ready" : "idle", note: ready ? (ready.agent ?? ready.lead) : null };
}
