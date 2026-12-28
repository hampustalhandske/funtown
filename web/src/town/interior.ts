import type { Character, House, Station } from "../../../server/types.ts";
import type { Placed, Pose, Spot } from "./layout.ts";
import { keyOf, poseOf } from "./placed.ts";
import { colourFor } from "./kit/palette.ts";
import { costumeOf, type Costume } from "./folk.ts";
import type { DrawPart } from "./lead-draw.ts";
import type { LeadSeats, LeadWhere } from "./lead-places.ts";

/** A place in a classroom; +z faces the camera, the front of the room (leads, whiteboard) is at -z. */
export type InPlaced =
  | { kind: "lead"; id: string; colour: string; pose: Pose; at: Spot; place: LeadWhere; facing: number }
  | ({ kind: "hat"; id: string; lead: string; colour: string; pose: Pose; at: Spot; station: Station; standing: boolean } & Costume)
  | { kind: "parcel"; cwd: string; number: number }
  | { kind: "observer"; at: Spot };
/** A place as drawn: a figure that has left carries the time it started to (`leftAt`). */
export type Drawn = InPlaced & { leftAt?: number };

/** Where the first lead stands: the front left, beside the board and in front of its desk. */
export const FRONT: Spot = { x: -4.1, z: -3.85 };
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
/** The room's floor, whoever is in it: from the front wall's face, just behind the board, to the open back, and wide enough for a station along each side wall. */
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
export type Seats = ReadonlyMap<string, Seat>;

/** The house's subagents that are not done, in house order: the room's workers. */
const workersOf = (house: House): Character[] => house.leads.flatMap((lead) => lead.subagents.filter((sub) => sub.stage !== "done"));

/** When worker `c` in `seat` may move to the station it wants, or Infinity when it stays: it wants none, or it asks or is stuck. */
const dueAt = (c: Character, seat: Seat): number =>
  c.stage === "working" && wantedStation(c) !== seat.station ? seat.since + MIN_STAY_MS : Infinity;

/**
 * The room's seats at `now`, after `before` (empty for a room just opened, which seats everyone at once): a newcomer takes the
 * lowest free index at the station it wants, a worker gone or done is dropped and its place stays free (nobody shifts up),
 * and a worker that wants another station moves there, to the lowest free index, once it has been where it is for
 * `MIN_STAY_MS`, unless it asks or is stuck. Pure.
 */
export function seatsAfter(before: Seats, house: House, now: number): Seats {
  const workers = workersOf(house);
  const seats = new Map<string, Seat>();
  for (const c of workers) {
    const seat = before.get(c.id);
    if (seat) seats.set(c.id, seat);
  }
  const take = (station: Station): Seat => {
    const taken = new Set([...seats.values()].filter((s) => s.station === station).map((s) => s.index));
    let index = 0;
    while (taken.has(index)) index++;
    return { station, index, since: now };
  };
  for (const c of workers) {
    const seat = seats.get(c.id);
    if (seat && dueAt(c, seat) > now) continue;
    seats.delete(c.id);
    seats.set(c.id, take(wantedStation(c)));
  }
  return seats;
}

/** When the first waiting move among `seats` comes due (never before `now`), so the room is drawn again then; Infinity with none. Pure. */
export function nextMoveAt(seats: Seats, house: House, now: number): number {
  const due = Math.min(...workersOf(house).map((c) => {
    const seat = seats.get(c.id);
    return seat ? dueAt(c, seat) : Infinity;
  }));
  return due === Infinity ? due : Math.max(now, due);
}

/** How many stools each station has; its next comers stand. */
export const STOOLS = 3;
/** How far apart a station's stools stand along its wall. */
export const STOOL_GAP = 0.5;

/**
 * A crowd larger than its places stands again from the first of them, each time a little off: half a step (`HALF`) toward its
 * wall on every other round, and `ROUND` further toward the room with each round. A round is then more than 0.3 from the
 * one before it (half a step across, `ROUND` along) and from the one two before it (two `ROUND`s along), so no two places meet.
 */
const HALF = 0.275;
const ROUND = 0.16;
export const again = (at: Spot, wall: -1 | 1, round: number): Spot =>
  round === 0 ? at : { x: at.x + wall * HALF * (round % 2), z: at.z + ROUND * round };

/** A station's row of standing places across the room at depth `z`, in the order its crowd takes them. */
const row = (z: number, xs: number[]): Spot[] => xs.map((x) => ({ x, z }));

/**
 * Each station's wall (-1 the left, 1 the right), how far from the room's middle line its stools stand (its furniture stands
 * between them and the aisle, `room.ts`), the depth of its frontmost stool, and where its crowd stands: the planning table,
 * the bench and the test bench on the right wall, inspection and the bookshelf on the left behind the leads, front to back,
 * all within the floor the king's camera sees at 1440 by 900. A crowd stands in a row across the room just past one end of
 * its station's furniture, where the king sees it, the first comers nearest the aisle, where they hide the least of the
 * station: past the back end of every station but the planning table, whose crowd stands in the front corner, since its back
 * end is the bench's. Inspection's stools stand nearest the wall, and its second comer stands by the wall rather than next to
 * the first, so from the king's place none of them stands over the leads in front of them. Each row keeps half a unit from
 * every stool.
 */
type StationAt = { wall: -1 | 1; x: number; z: number; standing: Spot[] };
const STATION_AT: Record<Station, StationAt> = {
  planning: { wall: 1, x: 4.1, z: -3.75, standing: [{ x: 4.4, z: -4.25 }, { x: 4.95, z: -4.25 }] },
  bench: { wall: 1, x: 4.1, z: -2.25, standing: row(-0.75, [2.3, 2.85, 3.4]) },
  "test-bench": { wall: 1, x: 4.1, z: -0.25, standing: row(1.25, [2.3, 2.85, 3.4]) },
  inspection: { wall: -1, x: 4.7, z: -2.2, standing: row(-0.7, [-2.2, -4.0]) },
  bookshelf: { wall: -1, x: 4.4, z: -0.2, standing: row(1.3, [-2.05, -2.6, -3.15, -3.7]) },
};

/** Which wall `station` stands along: -1 the left, 1 the right. */
export const wallOf = (station: Station): -1 | 1 => STATION_AT[station].wall;
/** How many stand at `station` once its stools are taken, before its crowd stands again a little off (`again`). */
export const standingRoom = (station: Station): number => STATION_AT[station].standing.length;

/**
 * Place `index` at `station`: its `STOOLS` stools in a row along its wall first, then its standing places; a larger crowd
 * stands in those places again, each round a little off (`again`).
 */
export function placeOf(station: Station, index: number): { at: Spot; standing: boolean } {
  const { wall, x, z, standing } = STATION_AT[station];
  if (index < STOOLS) return { at: { x: wall * x, z: z + index * STOOL_GAP }, standing: false };
  const k = index - STOOLS;
  return { at: again(standing[k % standing.length], wall, Math.floor(k / standing.length)), standing: true };
}

/**
 * Where leads stand: the front left, left of the board and in front of the left wall's stations; the first two side by side
 * at the front (each with its desk behind it), the third between and behind them, where from the king's place none hides
 * another and no worker hides any. A fourth and later stand again from the first place, a little off (`again`).
 */
const LEADS: Spot[] = [FRONT, { x: -5.0, z: FRONT.z }, { x: -4.25, z: -3.2 }];
/** The i-th lead's place. */
export const leadSpot = (i: number): Spot => again(LEADS[i % LEADS.length], -1, Math.floor(i / LEADS.length));

/** Whether a lead whose draw is `draw` stands at the board's edge: it is walking there or drawing, not walking back. */
export const atBoard = (draw?: { part: DrawPart }): boolean => draw !== undefined && draw.part !== "back";

/**
 * Where everyone in `house` stands: its leads in its colour, each at its seat in `leads` (`leadsAfter`: its desk, the watch
 * spot, the planning table or, while it draws, the board's edge), each working subagent at its seat in `seats` (`seatsAfter`) with
 * its station and whether it stands, every open parcel (drawn as a coin on the board, with no
 * spot on the floor: its place is what the coin is picked and hovered as, and its button in the accessible list), and the
 * observer at the back of the aisle. Done subagents, and any lead or subagent the seats have no seat for, are not placed; a
 * needs-you or stuck subagent keeps its seat with its pose.
 * Pure: the same House and seats always give the same places.
 */
export function interior(house: House, seats: Seats, leads: LeadSeats): InPlaced[] {
  const colour = colourFor(house.project);
  const placed: InPlaced[] = [];
  for (const lead of house.leads) {
    const seat = leads.get(lead.id);
    if (seat) placed.push({ kind: "lead", id: lead.id, colour, pose: poseOf(lead), at: seat.at, place: atBoard(seat.draw) ? "board" : seat.place, facing: seat.facing });
  }
  for (const lead of house.leads) {
    for (const sub of lead.subagents) {
      const seat = seats.get(sub.id);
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
