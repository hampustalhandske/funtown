import type { Character, House, Station } from "../../../server/types.ts";
import { keyOf, poseOf, type Placed, type Pose, type Spot } from "./layout.ts";
import { colourFor } from "./kit/palette.ts";
import { costumeOf, type Costume } from "./folk.ts";

/** A place in a classroom; +z faces the camera, the front of the room (leads, whiteboard) is at -z. */
export type InPlaced =
  | { kind: "lead"; id: string; colour: string; pose: Pose; at: Spot }
  | ({ kind: "hat"; id: string; lead: string; colour: string; pose: Pose; at: Spot; station: Station; standing: boolean } & Costume)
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
/** The room's floor, whoever is in it: from the front wall's face, just behind the board, to the open back, and wide enough for the bookshelf's crowd in the front right corner. */
export const ROOM = { minX: -5.6, maxX: 5.6, minZ: BOARD.z - 0.05, maxZ: 5.4 };

/** The stations whose agent types are named exactly, by the last part of the type after any `:`, as Claude Code sends it. */
const BY_NAME = new Map<string, Station>([
  ["test-writer", "test-bench"],
  ...["explorer", "Explore", "web-fetch", "cite-check", "claude-code-guide"].map((name): [string, Station] => [name, "bookshelf"]),
  ["Plan", "planning"],
  ["qa-spec", "inspection"],
  ["simplifier", "inspection"],
]);

/**
 * Where worker `c` wants to work: the server's `station` (from the phase file) first; for an implementer, the test bench
 * after a test edit and the bench otherwise; else the role table: an exact name, any type with "review" in it (any case) at
 * inspection, and every other type, or none, at the bench (a "merge" type among them).
 */
export function wantedStation(c: Character): Station {
  if (c.station) return c.station;
  const name = c.role?.split(":").pop() ?? "";
  if (name === "implementer") return c.edit === "test" ? "test-bench" : "bench";
  return BY_NAME.get(name) ?? (/review/i.test(name) ? "inspection" : "bench");
}

/** How long a worker stays at a station before it moves to another. */
export const MIN_STAY_MS = 20_000;
/** A worker's seat: its station, its place there (`STOOLS` stools first, then the standing places) and when it came there. */
export type Seat = { station: Station; index: number; since: number };
/** Every working subagent's seat in a room, by its id. */
export type Seats = Readonly<Record<string, Seat>>;

/** The house's subagents that are not done, in house order: the room's workers. */
const workersOf = (house: House): Character[] => house.leads.flatMap((lead) => lead.subagents.filter((sub) => sub.stage !== "done"));

/** When worker `c` in `seat` may move to the station it wants, or Infinity when it stays: it wants none, or it asks or is stuck. */
const dueAt = (c: Character, seat: Seat): number =>
  c.stage === "working" && wantedStation(c) !== seat.station ? seat.since + MIN_STAY_MS : Infinity;

/**
 * The room's seats at `now`, after `before` (`{}` for a room just opened, which seats everyone at once): a newcomer takes the
 * lowest free index at the station it wants, a worker gone or done is dropped and its place stays free (nobody shifts up),
 * and a worker that wants another station moves there, to the lowest free index, once it has been where it is for
 * `MIN_STAY_MS`, unless it asks or is stuck. Pure.
 */
export function seatsAfter(before: Seats, house: House, now: number): Seats {
  const workers = workersOf(house);
  const seats: Record<string, Seat> = {};
  for (const c of workers) if (before[c.id]) seats[c.id] = before[c.id];
  const take = (station: Station): Seat => {
    const taken = new Set(Object.values(seats).filter((s) => s.station === station).map((s) => s.index));
    let index = 0;
    while (taken.has(index)) index++;
    return { station, index, since: now };
  };
  for (const c of workers) {
    const seat = seats[c.id];
    if (seat && dueAt(c, seat) > now) continue;
    delete seats[c.id];
    seats[c.id] = take(wantedStation(c));
  }
  return seats;
}

/** When the first waiting move among `seats` comes due (never before `now`), so the room is drawn again then; Infinity with none. Pure. */
export function nextMoveAt(seats: Seats, house: House, now: number): number {
  const due = Math.min(...workersOf(house).map((c) => (seats[c.id] ? dueAt(c, seats[c.id]) : Infinity)));
  return due === Infinity ? due : Math.max(now, due);
}

/** How many stools each station has; its next comers stand. */
export const STOOLS = 3;
/** How far the stools stand from the room's middle line, how far apart along the wall, and how far each standing row is from the one before, toward the aisle. */
const STOOL_X = 4.1;
const STOOL_GAP = 0.6;
const STANDING_ROW = 0.55;
const STANDING_ROWS = 2;

/**
 * Where a station's crowd stands: its first standing place, the step to the next in a row of `STOOLS`, and the step to the
 * next row. Rows run beside the stools, one behind the other toward the aisle.
 */
type Standing = { at: Spot; along: Spot; row: Spot };
const behind = (wall: -1 | 1, z: number): Standing => ({ at: { x: wall * (STOOL_X - STANDING_ROW), z }, along: { x: 0, z: STOOL_GAP }, row: { x: -wall * STANDING_ROW, z: 0 } });

/**
 * Each station's wall (-1 the left, 1 the right), the depth of its frontmost stool and where its crowd stands: the bench and
 * the test bench on the left wall behind the leads, the bookshelf, inspection and the planning table on the right, front to
 * back, all within the floor the king's camera sees. The bookshelf's crowd stands in the front right corner, ahead of its
 * stools and right of the board, since from the king's place a figure toward the aisle there hides the board's corner.
 */
const STATION_AT: Record<Station, { wall: -1 | 1; z: number; standing: Standing }> = {
  bench: { wall: -1, z: -1.2, standing: behind(-1, -1.2) },
  "test-bench": { wall: -1, z: 0.6, standing: behind(-1, 0.6) },
  bookshelf: { wall: 1, z: -3, standing: { at: { x: 4.2, z: -3.6 }, along: { x: 0.5, z: 0 }, row: { x: 0, z: -0.6 } } },
  inspection: { wall: 1, z: -1.2, standing: behind(1, -1.2) },
  planning: { wall: 1, z: 0.6, standing: behind(1, 0.6) },
};

/**
 * Place `index` at `station`: the stools along its wall first, then rows of `STOOLS` standing, `STANDING_ROWS` deep; a
 * larger crowd stands in those rows again, each time a half step further back.
 */
export function placeOf(station: Station, index: number): { at: Spot; standing: boolean } {
  const { wall, z, standing } = STATION_AT[station];
  if (index < STOOLS) return { at: { x: wall * STOOL_X, z: z + index * STOOL_GAP }, standing: false };
  const k = index - STOOLS;
  const [row, along, round] = [Math.floor(k / STOOLS) % STANDING_ROWS, k % STOOLS, Math.floor(k / (STOOLS * STANDING_ROWS))];
  const { at, along: a, row: r } = standing;
  return { at: { x: at.x + along * a.x + row * r.x, z: at.z + along * a.z + row * r.z + (round * STOOL_GAP) / 2 }, standing: true };
}

/** Leads stand at the front left two deep, `LEAD_ROW` apart; a second column stands `LEAD_COLUMN` right of the first and half a row back, so it keeps clear of the board. */
const LEAD_ROW = 1;
const LEAD_COLUMN = 0.6;

/** The i-th lead: the first column's two places, then the second's, then all four again a half row further back. */
const leadSpot = (i: number): Spot => {
  const [row, column, round] = [i % 2, Math.floor(i / 2) % 2, Math.floor(i / 4)];
  return { x: FRONT.x + column * LEAD_COLUMN, z: FRONT.z + LEAD_ROW * (row + (column + round) / 2) };
};

/**
 * Where everyone in `house` stands: its leads at the front left in its colour, each working subagent at its seat in
 * `seats` (`seatsAfter`) with its station and whether it stands, every open parcel (drawn as a coin on the board, with no
 * spot on the floor: its place is what the coin is picked and hovered as, and its button in the accessible list), and the
 * observer at the back of the aisle. Done subagents, and any subagent `seats` has no seat for, are not placed; a
 * needs-you or stuck subagent keeps its seat with its pose.
 * Pure: the same House and seats always give the same places.
 */
export function interior(house: House, seats: Seats): InPlaced[] {
  const colour = colourFor(house.project);
  const placed: InPlaced[] = [];
  house.leads.forEach((lead, i) => placed.push({ kind: "lead", id: lead.id, colour, pose: poseOf(lead), at: leadSpot(i) }));
  for (const lead of house.leads) {
    for (const sub of lead.subagents) {
      const seat = seats[sub.id];
      if (sub.stage === "done" || !seat) continue;
      placed.push({ kind: "hat", id: sub.id, lead: lead.id, colour, ...costumeOf(sub.role, false), pose: poseOf(sub), station: seat.station, ...placeOf(seat.station, seat.index) });
    }
  }
  (house.parcels ?? []).forEach((parcel) => placed.push({ kind: "parcel", cwd: house.cwd, number: parcel.number }));
  placed.push({ kind: "observer", at: OBSERVER });
  return placed;
}

/**
 * `placed` as drawn now, plus each lead or hat in `before` that is no longer in it: as `leave` makes it from how it was drawn
 * and when it left (its earlier `leftAt`, else `now`), kept while `stays` says so (by default while that is under `LEAVE_MS`
 * ago). Nothing else is ever kept. The classroom and the town share it. Pure.
 */
export function withLeavers<D extends (InPlaced | Placed) & { leftAt?: number }>(
  before: D[], placed: D[], now: number, leave: (p: Extract<D, { kind: "lead" | "hat" }>, leftAt: number) => D,
  stays: (p: Extract<D, { kind: "lead" | "hat" }>, leftAt: number) => boolean = (_, leftAt) => now - leftAt < LEAVE_MS,
): D[] {
  const here = new Set(placed.map(keyOf));
  const left = before.flatMap((p) => {
    if ((p.kind !== "lead" && p.kind !== "hat") || here.has(keyOf(p))) return [];
    const [leader, leftAt] = [p as Extract<D, { kind: "lead" | "hat" }>, p.leftAt ?? now];
    return stays(leader, leftAt) ? [leave(leader, leftAt)] : [];
  });
  return [...placed, ...left];
}

/**
 * `placed` as drawn now, plus each lead or hat in `before` that is no longer in `placed`: where it stood, with `leftAt` (its
 * earlier `leftAt`, else `now`), so it can walk from there to the door; it is kept just while `walking` says it still walks
 * (its own key, `keyOf`), and the one frame it first leaves. Parcels and the observer are never kept. Pure.
 */
export const drawn = (before: Drawn[], placed: InPlaced[], now: number, walking: (key: string) => boolean): Drawn[] =>
  withLeavers<Drawn>(before, placed, now, (p, leftAt) => ({ ...p, leftAt }), (p) => p.leftAt === undefined || walking(keyOf(p)));
