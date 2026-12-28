import { STATIONS } from "../../../server/types.ts";
import { WALK_SPEED } from "./folk.ts";
import { DOOR, ROOM, placeOf, type Drawn } from "./interior.ts";
import type { Spot } from "./layout.ts";
import { keyOf } from "./placed.ts";
import { gaitOf, stepOf, type Walk, type Walks } from "./walk.ts";

/**
 * The walks inside a house's room: how a worker gets from the door to its place, from one place to another, and from its place
 * back to the door. The stops are the room's (`roomRoute`); the walk itself is the town's (`Walk`, `stepOf`). Pure.
 */

/**
 * How far from the room's middle line a walker's corridor runs: along each side wall, halfway between the wall and the stools
 * that stand furthest out, so it passes behind every station's workers.
 */
const CORRIDOR_X = (ROOM.maxX + Math.max(...STATIONS.map((s) => Math.abs(placeOf(s, 0).at.x)))) / 2;
/** The aisle's half width: where the king's press walk goes, up the middle from his place to the board. Nobody crosses it but at `CROSS_Z`. */
export const AISLE_HALF = 2;
/** Where the corridors are joined across the aisle: at the back, in front of the king's place. */
export const CROSS_Z = 2.6;

/** Where `p` meets its corridor: on the side it is on (a point in the aisle takes the side of `other`), at its own depth along the room. */
const mouth = (p: Spot, other: Spot): Spot => ({ x: (Math.abs(p.x) < AISLE_HALF ? (other.x < 0 ? -1 : 1) : Math.sign(p.x)) * CORRIDOR_X, z: p.z });

/** `stops` without any that repeats the one before it (a walk that starts on its corridor or lane has no leg to get there). */
const distinct = (stops: Spot[]): Spot[] => stops.filter((s, i) => i === 0 || s.x !== stops[i - 1].x || s.z !== stops[i - 1].z);

/**
 * The stops of a walk from `from` to `to`, any two points of the room (the door, a place, a lead's spot, a point on another
 * walk): straight out to the corridor along its side wall, along it, across the room at the back (`CROSS_Z`) when `to` is on
 * the other side, and straight in to `to`. A place's way in runs at its own depth, which for every place `interior.ts` gives
 * lies off the ends of every station's furniture and between its stools.
 */
export function roomRoute(from: Spot, to: Spot): Spot[] {
  if (from.x === to.x && from.z === to.z) return [from];
  const [a, b] = [mouth(from, to), mouth(to, from)];
  return distinct([from, a, ...(a.x === b.x ? [] : [{ x: a.x, z: CROSS_Z }, { x: b.x, z: CROSS_Z }]), b, to]);
}

/**
 * How far from the front wall the leads' lane runs, along the front of the room: between the board's ledge and the desks
 * behind the leads on one side, and the planning table's front end on the other, clearing each by more than a step
 * (`tests/town/lead-walks.test.ts` checks it against the furniture).
 */
export const LANE_Z = -4.05;

/**
 * The stops of a lead's walk from `from` to `to`, two points at the front of the room (its places, or a point on a walk
 * between them): straight out to the lane in front of the ledge and the desks (`LANE_Z`), along it, and straight in. Every
 * lead place lies off the stations' furniture, stools and standing places along those legs.
 */
export function leadRoute(from: Spot, to: Spot): Spot[] {
  if (from.x === to.x && from.z === to.z) return [from];
  return distinct([from, { x: from.x, z: LANE_Z }, { x: to.x, z: LANE_Z }, to]);
}

/** Where the lane meets the corridor along the right wall, by the door: the way in and out for a lead. */
export const LANE_END: Spot = { x: CORRIDOR_X, z: LANE_Z };

/** The stops of a lead's walk in from the door to `to`, a lead's place: along the right wall's corridor to the lane's end (`LANE_END`), then the lane. */
export const leadInRoute = (to: Spot): Spot[] => distinct([...roomRoute(DOOR, LANE_END), ...leadRoute(LANE_END, to)]);

/** The stops of a lead's walk out from `from`, a lead's place or a point on its way, to the door: along the lane to its end, then the right wall's corridor. */
export const leadOutRoute = (from: Spot): Spot[] => distinct([...leadRoute(from, LANE_END), ...roomRoute(LANE_END, DOOR)]);

/**
 * The walks going at `now` once `after` replaces `before` (what the room drew last): a lead or worker that was not drawn before
 * walks in from the door, one whose place changed walks from where it is to the new one, and one that has left (`leftAt`)
 * walks from where it is to the door. A worker's way is `roomRoute`; a lead's is along the front, the lane and the right wall's
 * corridor to the door: in from the door `leadInRoute`, out to it `leadOutRoute`, between its places (and from a point on its
 * way in) `leadRoute`. A walk already on its way to where its walker goes is kept. When nothing was drawn before, the room has
 * just opened and everyone is where they stand.
 */
export function roomWalksAfter(walks: Walks, before: Drawn[], after: Drawn[], now: number): Walks {
  const was = new Map(before.flatMap((p) => (p.kind === "lead" || p.kind === "hat" ? [[keyOf(p), p] as const] : [])));
  const next = new Map<string, Walk>();
  for (const p of after) {
    if (p.kind !== "lead" && p.kind !== "hat") continue;
    const [key, prev] = [keyOf(p), was.get(keyOf(p))];
    if (prev === undefined && before.length === 0) continue;
    const goal = p.leftAt === undefined ? p.at : DOOR;
    const cur = gaitOf(walks, key, now) === undefined ? undefined : walks.get(key);
    // Where it stands: at the end of the walk it is on, else at its last place (a newcomer, or a leaver whose walk is over, at the door).
    const parked = prev === undefined || prev.leftAt !== undefined ? DOOR : prev.at;
    const standing = cur === undefined ? parked : cur.route[cur.route.length - 1];
    if (Math.hypot(standing.x - goal.x, standing.z - goal.z) < 1e-6) {
      if (cur !== undefined) next.set(key, cur);
      continue;
    }
    const from = cur === undefined ? parked : stepOf(cur, now);
    const at = { x: from.x, z: from.z };
    const atDoor = at.x === DOOR.x && at.z === DOOR.z;
    const route = p.kind === "hat" ? roomRoute(at, goal) : p.leftAt !== undefined ? leadOutRoute(at) : atDoor ? leadInRoute(goal) : leadRoute(at, goal);
    next.set(key, { route, startedAt: now, speed: WALK_SPEED, gait: p.leftAt === undefined ? "about" : "home" });
  }
  return next;
}
