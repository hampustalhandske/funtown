import type { House } from "../../../server/types.ts";
import { keyOf, poseOf, type Placed, type Pose, type Spot } from "./layout.ts";
import { colourFor, hatFor, type HatKind } from "./kit/palette.ts";

/** A place in a classroom; +z faces the camera, the front of the room (leads, whiteboard) is at -z. */
export type InPlaced =
  | { kind: "lead"; id: string; colour: string; pose: Pose; at: Spot }
  | { kind: "hat"; id: string; lead: string; colour: string; hat: HatKind; pose: Pose; at: Spot }
  | { kind: "parcel"; cwd: string; number: number }
  | { kind: "observer"; at: Spot };
/** A place as drawn: a figure that has left carries the time it started to (`leftAt`). */
export type Drawn = InPlaced & { leftAt?: number };

/** Where the first lead stands: the front left, beside the board and in front of its desk. */
export const FRONT: Spot = { x: -4.3, z: -3 };
/** The whiteboard's middle, on the front wall. */
export const BOARD: Spot = { x: 0, z: -4.6 };
/** The whiteboard's face, in world units, and how high its middle is above the floor. */
export const BOARD_SIZE = { width: 7, height: 3.2 };
export const BOARD_HEIGHT = 2.75;
/** The ledge along the board's foot: how far it juts out, how far below the face's bottom edge its middle is, how thick it is, and how far in front of the board's middle its own middle is. */
export const LEDGE = { depth: 0.42, drop: 0.16, thick: 0.07, z: 0.2 };
/** How far in front of the board's middle its painted face lies: just clear of the white backing, whose front is 0.06 out. */
export const FACE_Z = 0.07;
/** Where things stand on the ledge: its top's height in the room, and the depth (z) of its middle. */
export const LEDGE_TOP = BOARD_HEIGHT - BOARD_SIZE.height / 2 - LEDGE.drop + LEDGE.thick / 2;
export const LEDGE_Z = BOARD.z + LEDGE.z;
/** Where the user, the king, stands: the back centre, in the aisle between the desk columns. */
export const OBSERVER: Spot = { x: 0, z: 3.4 };
/**
 * The press's walk: the king goes up the aisle to its end, clear of the desks, then a step right to its place by the board (to
 * the right of the board's middle, so it never stands in front of it); the whole walk takes `PRESS_MS`.
 */
export const AISLE_END: Spot = { x: 0, z: -1.55 };
export const PRESSED: Spot = { x: 1.25, z: -1.55 };
export const PRESS_MS = 1800;
/** How long a figure that has left is still drawn, walking off: to the door in a classroom, down the lane in the town. */
export const LEAVE_MS = 2500;
/** Just inside the room's door, on the right wall near the back: where figures come in and leave. */
export const DOOR: Spot = { x: 5.1, z: 3.4 };

/** Leads stand in a column along the room's front left, then one along the front right, each `LEADS_PER_COLUMN` deep, going back from the front. */
const LEADS_PER_COLUMN = 3;
const LEAD_ROW = 1;
const DESKS_PER_ROW = 4;
const DESK_GAP = 1.5;
const ROW_GAP = 1.5;
const FIRST_ROW = 0;

/** The i-th lead: the left column fills first, then the right, then the left goes on further back. */
const leadSpot = (i: number): Spot => ({
  x: Math.floor(i / LEADS_PER_COLUMN) % 2 === 0 ? FRONT.x : -FRONT.x,
  z: FRONT.z + LEAD_ROW * ((i % LEADS_PER_COLUMN) + LEADS_PER_COLUMN * Math.floor(i / (2 * LEADS_PER_COLUMN))),
});
/** The k-th student desk: rows of four facing the front, the first row nearest it, the columns centred (never on the aisle at x = 0). */
const deskSpot = (k: number): Spot => ({
  x: (k % DESKS_PER_ROW - (DESKS_PER_ROW - 1) / 2) * DESK_GAP,
  z: FIRST_ROW + ROW_GAP * Math.floor(k / DESKS_PER_ROW),
});

/**
 * Where everyone in `house` stands: its leads in columns at the front left and right in its colour, their
 * subagents at desks in rows of four facing the front (each lead's consecutive, in house order),
 * every open parcel (drawn as a coin on the board, with no spot on the floor: its place is what the coin is picked and
 * hovered as, and its button in the accessible list), and the observer at the back of the aisle. Done subagents are
 * not placed; a needs-you or stuck subagent keeps its desk with its pose.
 * Pure: the same House always gives the same places.
 */
export function interior(house: House): InPlaced[] {
  const colour = colourFor(house.project);
  const placed: InPlaced[] = [];
  house.leads.forEach((lead, i) => placed.push({ kind: "lead", id: lead.id, colour, pose: poseOf(lead), at: leadSpot(i) }));
  let desk = 0;
  for (const lead of house.leads) {
    for (const sub of lead.subagents) {
      if (sub.stage === "done") continue;
      placed.push({ kind: "hat", id: sub.id, lead: lead.id, colour, hat: hatFor(sub.role), pose: poseOf(sub), at: deskSpot(desk++) });
    }
  }
  (house.parcels ?? []).forEach((parcel) => placed.push({ kind: "parcel", cwd: house.cwd, number: parcel.number }));
  placed.push({ kind: "observer", at: OBSERVER });
  return placed;
}

/**
 * `placed` as drawn now, plus each lead or hat in `before` that is no longer in it: as `leave` makes it from how it was drawn
 * and when it left (its earlier `leftAt`, else `now`), kept while that is under `LEAVE_MS` ago. Nothing else is ever kept.
 * The classroom and the town share it. Pure.
 */
export function withLeavers<D extends (InPlaced | Placed) & { leftAt?: number }>(
  before: D[], placed: D[], now: number, leave: (p: Extract<D, { kind: "lead" | "hat" }>, leftAt: number) => D,
): D[] {
  const here = new Set(placed.map(keyOf));
  const left = before.flatMap((p) => {
    if ((p.kind !== "lead" && p.kind !== "hat") || here.has(keyOf(p))) return [];
    const leftAt = p.leftAt ?? now;
    return now - leftAt < LEAVE_MS ? [leave(p as Extract<D, { kind: "lead" | "hat" }>, leftAt)] : [];
  });
  return [...placed, ...left];
}

/**
 * `placed` as drawn now, plus each lead or hat in `before` that is no longer in `placed`: standing at
 * DOOR with `leftAt` (its earlier `leftAt`, else `now`), kept while `now - leftAt < LEAVE_MS`.
 * Parcels and the observer are never kept. Pure.
 */
export const drawn = (before: Drawn[], placed: InPlaced[], now: number): Drawn[] => withLeavers<Drawn>(before, placed, now, (p, leftAt) => ({ ...p, at: DOOR, leftAt }));
