import { WALK_SPEED } from "./folk.ts";
import { DOOR, type Drawn } from "./interior.ts";
import { keyOf, type Spot } from "./layout.ts";
import { gaitOf, stepOf, type Walk, type Walks } from "./walk.ts";

/**
 * The walks inside a house's room: how a worker gets from the door to its place, from one place to another, and from its place
 * back to the door. The stops are the room's (`roomRoute`); the walk itself is the town's (`Walk`, `stepOf`). Pure.
 */

/** How far from the room's middle line a walker's lane runs: past the standing rows' inner edge (3.0 from it), clear of the aisle. */
const LANE_X = 2.3;
/** The aisle's half width: where the king's press walk goes, up the middle from his place to the board. Nobody crosses it but at `CROSS_Z`. */
export const AISLE_HALF = 2;
/** The lanes run from just short of the board's ledge to the door's depth; a place beyond that is reached on a slant. */
const LANE_FRONT = -3.4;
const LANE_BACK = DOOR.z;
/** Where the lanes are joined across the aisle: at the back, in front of the king's place. */
export const CROSS_Z = 2.6;

const clamp = (z: number) => Math.min(LANE_BACK, Math.max(LANE_FRONT, z));
/** Where `p` meets its lane: on the side it is on (a point in the aisle takes the side of `other`), at its own depth along the room. */
const mouth = (p: Spot, other: Spot): Spot => ({ x: (Math.abs(p.x) < AISLE_HALF ? (other.x < 0 ? -1 : 1) : Math.sign(p.x)) * LANE_X, z: clamp(p.z) });

/**
 * The stops of a walk from `from` to `to`, any two points of the room (the door, a place, a lead's spot, a point on another
 * walk): out to its lane, a walkway between the standing rows and the aisle, along it, across the aisle at the back when `to` is
 * on the other side, and in along the lane's cross-lane to `to`. It never goes through a station's furniture, a stool or the
 * board's ledge (`footprints`).
 */
export function roomRoute(from: Spot, to: Spot): Spot[] {
  if (from.x === to.x && from.z === to.z) return [from];
  const [a, b] = [mouth(from, to), mouth(to, from)];
  const stops = [from, a, ...(a.x === b.x ? [] : [{ x: a.x, z: CROSS_Z }, { x: b.x, z: CROSS_Z }]), b, to];
  return stops.filter((s, i) => i === 0 || s.x !== stops[i - 1].x || s.z !== stops[i - 1].z);
}

/**
 * The walks going at `now` once `after` replaces `before` (what the room drew last): a lead or worker that was not drawn before
 * walks in from the door, one whose place changed walks from where it is to the new one, and one that has left (`leftAt`)
 * walks from where it is to the door. A walk already on its way to where its walker goes is kept. When nothing was drawn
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
    next.set(key, { route: roomRoute({ x: from.x, z: from.z }, goal), startedAt: now, speed: WALK_SPEED, gait: p.leftAt === undefined ? "about" : "home" });
  }
  return next;
}
