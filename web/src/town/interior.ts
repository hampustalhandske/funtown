import type { House } from "../../../server/types.ts";
import { keyOf, poseOf, type Placed, type Pose, type Spot } from "./layout.ts";
import { colourFor, hatFor, type HatKind } from "./kit/palette.ts";

/** A place in a classroom; +z faces the camera, the front of the room (leads, whiteboard) is at -z. */
export type InPlaced =
  | { kind: "lead"; id: string; colour: string; pose: Pose; at: Spot }
  | { kind: "hat"; id: string; lead: string; colour: string; hat: HatKind; pose: Pose; at: Spot }
  | { kind: "parcel"; cwd: string; number: number; at: Spot }
  | { kind: "observer"; at: Spot };
/** A place as drawn: a figure that has left carries the time it started to (`leftAt`). */
export type Drawn = InPlaced & { leftAt?: number };
export type BoardStep = { label: string; state: "done" | "now" | "next" | "later" };
export type Board = { project: string; phase: string | null; note: string | null; steps: BoardStep[] };

/** The middle of the row of leads across the front of the room. */
export const FRONT: Spot = { x: 0, z: -3 };
/** The whiteboard's middle, on the front wall behind the leads. */
export const BOARD: Spot = { x: 0, z: -4.6 };
/** The middle of the table by the door, back right. */
export const TABLE: Spot = { x: 4.1, z: 3.4 };
/** Where the user, the king, stands: the back centre, in the aisle between the desk columns. */
export const OBSERVER: Spot = { x: 0, z: 5.2 };
/** How long a figure that has left is still drawn, walking off: to the door in a classroom, down the lane in the town. */
export const LEAVE_MS = 2500;
/** Just inside the room's door, on the right wall at the table's depth: where figures come in and leave. */
export const DOOR: Spot = { x: 5.1, z: TABLE.z };

const LEAD_GAP = 1.5;
const DESKS_PER_ROW = 4;
const DESK_GAP = 1.5;
const ROW_GAP = 1.5;
const FIRST_ROW = 0;
export const PARCEL_GAP = 0.5;
export const PARCELS_PER_ROW = 3;

/** The i-th of `count` leads, side by side across the front and centred on FRONT. */
const leadSpot = (i: number, count: number): Spot => ({ x: FRONT.x + (i - (count - 1) / 2) * LEAD_GAP, z: FRONT.z });
/** The k-th student desk: rows of four facing the front, the first row nearest it, the columns centred (never on the aisle at x = 0). */
const deskSpot = (k: number): Spot => ({
  x: (k % DESKS_PER_ROW - (DESKS_PER_ROW - 1) / 2) * DESK_GAP,
  z: FIRST_ROW + ROW_GAP * Math.floor(k / DESKS_PER_ROW),
});
/** The k-th parcel on the table: rows of three centred on it, each further row nearer the front. */
const tableSpot = (k: number): Spot => ({
  x: TABLE.x + ((k % PARCELS_PER_ROW) - (PARCELS_PER_ROW - 1) / 2) * PARCEL_GAP,
  z: TABLE.z - PARCEL_GAP * Math.floor(k / PARCELS_PER_ROW),
});

/**
 * Where everyone in `house` stands: its leads side by side across the front in its colour, their
 * subagents at desks in rows of four facing the front (each lead's consecutive, in house order),
 * its open parcels on the table by the door, and the observer at the back. Done subagents are
 * not placed; a needs-you or stuck subagent keeps its desk with its pose.
 * Pure: the same House always gives the same places.
 */
export function interior(house: House): InPlaced[] {
  const colour = colourFor(house.project);
  const placed: InPlaced[] = [];
  house.leads.forEach((lead, i) => placed.push({ kind: "lead", id: lead.id, colour, pose: poseOf(lead), at: leadSpot(i, house.leads.length) }));
  let desk = 0;
  for (const lead of house.leads) {
    for (const sub of lead.subagents) {
      if (sub.stage === "done") continue;
      placed.push({ kind: "hat", id: sub.id, lead: lead.id, colour, hat: hatFor(sub.role), pose: poseOf(sub), at: deskSpot(desk++) });
    }
  }
  (house.parcels ?? []).forEach((parcel, k) => placed.push({ kind: "parcel", cwd: house.cwd, number: parcel.number, at: tableSpot(k) }));
  placed.push({ kind: "observer", at: OBSERVER });
  return placed;
}

/**
 * What the whiteboard says: the project, the phase file's phase and note, and its steps marked
 * done before the phase, now at it, next after it and later beyond; a phase outside the steps
 * leaves every step later; no steps gives none; no phase file gives a null phase.
 */
export function boardOf(house: House): Board {
  const file = house.phase;
  const labels = file?.steps ?? [];
  const at = file ? labels.indexOf(file.phase) : -1;
  const steps = labels.map((label, i): BoardStep => ({
    label,
    state: at < 0 ? "later" : i < at ? "done" : i === at ? "now" : i === at + 1 ? "next" : "later",
  }));
  return { project: house.project, phase: file?.phase ?? null, note: file?.note ?? null, steps };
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
