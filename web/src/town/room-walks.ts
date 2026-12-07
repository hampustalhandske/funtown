import { STATIONS } from "../../../server/types.ts";
import { WALK_SPEED } from "./folk.ts";
import { DOOR, ROOM, placeOf, type Drawn } from "./interior.ts";
import { keyOf, type Spot } from "./layout.ts";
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

/**
 * The stops of a walk from `from` to `to`, any two points of the room (the door, a place, a lead's spot, a point on another
 * walk): straight out to the corridor along its side wall, along it, across the room at the back (`CROSS_Z`) when `to` is on
 * the other side, and straight in to `to`. A place's way in runs at its own depth, which for every place `interior.ts` gives
 * lies off the ends of every station's furniture and between its stools.
 */
export function roomRoute(from: Spot, to: Spot): Spot[] {
  if (from.x === to.x && from.z === to.z) return [from];
  const [a, b] = [mouth(from, to), mouth(to, from)];
  const stops = [from, a, ...(a.x === b.x ? [] : [{ x: a.x, z: CROSS_Z }, { x: b.x, z: CROSS_Z }]), b, to];
  return stops.filter((s, i) => i === 0 || s.x !== stops[i - 1].x || s.z !== stops[i - 1].z);
}

/**
 * How far from the front wall the leads' lane runs, along the front of the room: between the board's ledge (whose front is
 * at -4.19) and the desks behind the leads (at -4.175) on one side, and the planning table's front end (-3.9) on the other,
 * so it clears each by more than a step.
 */
export const LANE_Z = -4.05;

/** Where the lane ends: past it (behind the planning table's stools, by the side wall) the lane would pass a step from the table's standing places. */
export const BEHIND_X = 4.5;

/**
 * The stops of a lead's walk from `from` to `to`, two points at the front of the room (its places, or a point on a walk
 * between them): straight out to the lane in front of the ledge and the desks (`LANE_Z`), along it, and straight in. Every
 * lead place lies off the stations' furniture, stools and standing places along those legs. A walk to or from a point behind
 * the planning stools (`BEHIND_X`) goes the room's way (`roomRoute`), along the side wall's corridor.
 */
export function leadRoute(from: Spot, to: Spot): Spot[] {
  if (from.x === to.x && from.z === to.z) return [from];
  if (from.x > BEHIND_X || to.x > BEHIND_X) return roomRoute(from, to);
  const stops = [from, { x: from.x, z: LANE_Z }, { x: to.x, z: LANE_Z }, to];
  return stops.filter((s, i) => i === 0 || s.x !== stops[i - 1].x || s.z !== stops[i - 1].z);
}

/**
 * The walks going at `now` once `after` replaces `before` (what the room drew last): a lead or worker that was not drawn before
 * walks in from the door, one whose place changed walks from where it is to the new one, and one that has left (`leftAt`)
 * walks from where it is to the door. A worker's way is `roomRoute`; a lead's between its places is `leadRoute`, along the
 * front, unless it is coming in or leaving, or still on its way in from the door, which keep `roomRoute`. A walk already on its way to where its walker goes is kept. When nothing was drawn
 * before, the room has just opened and everyone is where they stand.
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
    const fromDoor = prev === undefined || prev.leftAt !== undefined || (cur !== undefined && cur.route[0].x === DOOR.x && cur.route[0].z === DOOR.z);
    const route = p.kind === "lead" && p.leftAt === undefined && !fromDoor ? leadRoute : roomRoute;
    next.set(key, { route: route({ x: from.x, z: from.z }, goal), startedAt: now, speed: WALK_SPEED, gait: p.leftAt === undefined ? "about" : "home" });
  }
  return next;
}
