import { describe, expect, test } from "vitest";
import { DOOR, FRONT, OBSERVER, STOOLS, placeOf, type Drawn } from "../../web/src/town/interior.ts";
import { footprints } from "../../web/src/town/room.ts";
import { AISLE_HALF, CROSS_Z, roomRoute, roomWalksAfter } from "../../web/src/town/room-walks.ts";
import { WALK_SPEED } from "../../web/src/town/folk.ts";
import { along, gaitOf, routeLength, stepOf, walkEnd } from "../../web/src/town/walk.ts";
import type { Spot } from "../../web/src/town/layout.ts";

const STATIONS = ["bench", "test-bench", "bookshelf", "inspection", "planning"] as const;
/** Every place a worker can have in a crowd of fifteen at a station: its stools and, past them, twelve standing (two rounds of rows). */
const PLACES: { name: string; at: Spot }[] = STATIONS.flatMap((s) => Array.from({ length: STOOLS + 12 }, (_, i) => ({ name: `${s} ${i}`, at: placeOf(s, i).at })));
/** The leads' places: front row, second column, and each again half a row back. */
const LEADS: { name: string; at: Spot }[] = Array.from({ length: 8 }, (_, i) => {
  const [row, column, round] = [i % 2, Math.floor(i / 2) % 2, Math.floor(i / 4)];
  return { name: `lead ${i}`, at: { x: FRONT.x + column * 0.6, z: FRONT.z + row + (column + round) / 2 } };
});
/** How near a walker's middle may come to a piece of furniture. */
const CLEAR = 0.1;

/** Every point of `route` in strides of a tenth. */
function samples(route: Spot[]) {
  const out: Spot[] = [];
  for (let d = 0; d <= routeLength(route); d += 0.1) out.push(along(route, d));
  out.push(along(route, routeLength(route)));
  return out;
}
type Rect = { x0: number; x1: number; z0: number; z1: number };
const inRect = (s: Spot, r: Rect, margin: number) => s.x > r.x0 - margin && s.x < r.x1 + margin && s.z > r.z0 - margin && s.z < r.z1 + margin;
/** The footprints `route` may not enter: all of them but the stool it starts or ends on, which its walker sits on or gets up from. */
const blocking = (route: Spot[]) => footprints().filter((r) => ![route[0], route[route.length - 1]].some((p) => inRect(p, r, 0)));
/** Fails for the first sample of the route from `a` to `b` that is within `CLEAR` of a footprint. */
function expectClear(label: string, a: Spot, b: Spot) {
  const route = roomRoute(a, b);
  const walls = blocking(route);
  for (const s of samples(route)) for (const r of walls) if (inRect(s, r, CLEAR)) expect.fail(`${label} goes through (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`);
}

describe("roomRoute", () => {
  test("a_route_starts_and_ends_where_it_is_asked_to_and_a_walk_from_a_place_to_itself_goes_nowhere", () => {
    const to = placeOf("bench", 1).at;
    const route = roomRoute(DOOR, to);
    expect(route[0]).toEqual(DOOR);
    expect(route[route.length - 1]).toEqual(to);
    expect(routeLength(roomRoute(DOOR, DOOR))).toBe(0);
  });

  test("from_the_door_to_every_place_and_back_the_route_keeps_clear_of_every_station_stool_and_the_ledge", () => {
    // Catches a straight cut through a bench, a stool, or the board's ledge, which the bookshelf's front row stands beside.
    expect(footprints().length, "five stations, their stools and the ledge").toBe(5 + 5 * STOOLS + 1);
    for (const { name, at } of [...PLACES, ...LEADS]) {
      expectClear(`${name} from the door`, DOOR, at);
      expectClear(`${name} to the door`, at, DOOR);
    }
  });

  test("between_places_the_route_keeps_clear_of_every_footprint", () => {
    const some = [...PLACES.filter((_, i) => i % 4 === 0), ...LEADS];
    for (const a of some) for (const b of some) expectClear(`${a.name} to ${b.name}`, a.at, b.at);
  });

  test("the_aisle_is_crossed_only_at_the_back_in_front_of_the_kings_place", () => {
    // Catches a walker who cuts across the aisle the king's press walks up.
    expect(CROSS_Z).toBeLessThan(OBSERVER.z);
    expect(CROSS_Z).toBeGreaterThan(OBSERVER.z - 1.5);
    let crossings = 0;
    for (const a of PLACES) {
      for (const b of PLACES.filter((_, i) => i % 7 === 0)) {
        if (Math.sign(a.at.x) === Math.sign(b.at.x)) continue;
        crossings++;
        for (const s of samples(roomRoute(a.at, b.at))) if (Math.abs(s.x) < AISLE_HALF) expect(s.z, `${a.name} to ${b.name} at (${s.x}, ${s.z})`).toBeGreaterThanOrEqual(CROSS_Z - 1e-6);
      }
    }
    expect(crossings).toBeGreaterThan(100);
  });

  test("a_route_between_two_places_on_the_same_side_stays_on_that_side", () => {
    for (const s of samples(roomRoute(placeOf("bench", 0).at, placeOf("test-bench", 2).at))) expect(s.x).toBeLessThan(-AISLE_HALF);
  });
});

describe("roomWalksAfter", () => {
  const hat = (id: string, at: Spot, over: Partial<Extract<Drawn, { kind: "hat" }>> = {}): Drawn => ({
    kind: "hat", id, lead: "a1", colour: "#abc", animal: "beaver", hat: "cap", clothes: [], pose: "work", at, station: "bench", standing: false, ...over,
  });
  const observer: Drawn = { kind: "observer", at: OBSERVER };
  const bench = placeOf("bench", 0).at;
  const planning = placeOf("planning", 0).at;
  const KEY = "character:x1";

  test("the_room_first_shown_has_no_walks_and_everyone_sits_at_their_place", () => {
    expect(roomWalksAfter(new Map(), [], [hat("x1", bench), observer], 0).size).toBe(0);
  });

  test("a_newcomer_walks_from_the_door_to_its_place_at_the_towns_pace_and_then_stays", () => {
    const walks = roomWalksAfter(new Map(), [observer], [hat("x1", bench), observer], 1000);
    const walk = walks.get(KEY)!;
    expect(walk.route[0]).toEqual(DOOR);
    expect(walk.route[walk.route.length - 1]).toEqual(bench);
    expect(walk.speed).toBe(WALK_SPEED);
    expect(walkEnd(walk)).toBeCloseTo(1000 + (routeLength(walk.route) / WALK_SPEED) * 1000);
    expect(gaitOf(walks, KEY, walkEnd(walk) - 1)).toBeDefined();
    expect(gaitOf(walks, KEY, walkEnd(walk))).toBeUndefined();
    // A later draw while it walks keeps the same walk; one after it has arrived starts none.
    const now = [hat("x1", bench), observer];
    expect(roomWalksAfter(walks, now, now, 2000).get(KEY)).toBe(walk);
    expect(roomWalksAfter(walks, now, now, walkEnd(walk) + 1).size).toBe(0);
  });

  test("a_worker_that_moves_walks_from_its_old_place_and_when_sent_on_again_from_where_it_is", () => {
    const moved = [hat("x1", planning, { station: "planning" }), observer];
    const walks = roomWalksAfter(new Map(), [hat("x1", bench), observer], moved, 0);
    const walk = walks.get(KEY)!;
    expect(walk.route[0]).toEqual(bench);
    expect(walk.route[walk.route.length - 1]).toEqual(planning);
    const mid = stepOf(walk, 2000);
    const shelf = placeOf("bookshelf", 0).at;
    const again = roomWalksAfter(walks, moved, [hat("x1", shelf, { station: "bookshelf" }), observer], 2000).get(KEY)!;
    expect(again.route[0]).toMatchObject({ x: mid.x, z: mid.z });
    expect(again.route[again.route.length - 1]).toEqual(shelf);
    expect(again.startedAt).toBe(2000);
  });

  test("a_leaver_walks_from_its_place_to_the_door_and_its_walk_ends_there", () => {
    const gone = hat("x1", bench, { leftAt: 5000 });
    const walks = roomWalksAfter(new Map(), [hat("x1", bench), observer], [gone, observer], 5000);
    const walk = walks.get(KEY)!;
    expect(walk.route[0]).toEqual(bench);
    expect(walk.route[walk.route.length - 1]).toEqual(DOOR);
    expect(stepOf(walk, walkEnd(walk))).toMatchObject({ x: DOOR.x, z: DOOR.z });
    expect(roomWalksAfter(walks, [gone, observer], [gone, observer], 6000).get(KEY)).toBe(walk);
  });

  test("a_leaver_that_comes_back_turns_from_where_it_is_to_its_place", () => {
    const gone = hat("x1", bench, { leftAt: 5000 });
    const walks = roomWalksAfter(new Map(), [hat("x1", bench), observer], [gone, observer], 5000);
    const here = stepOf(walks.get(KEY)!, 6000);
    const back = roomWalksAfter(walks, [gone, observer], [hat("x1", bench), observer], 6000).get(KEY)!;
    expect(back.route[0]).toMatchObject({ x: here.x, z: here.z });
    expect(back.route[back.route.length - 1]).toEqual(bench);
  });

  test("a_lead_walks_in_and_out_the_same_way", () => {
    const lead = (at: Spot, over = {}): Drawn => ({ kind: "lead", id: "a1", colour: "#abc", pose: "work", at, ...over });
    const walks = roomWalksAfter(new Map(), [observer], [lead(FRONT), observer], 0);
    expect(walks.get("character:a1")!.route[0]).toEqual(DOOR);
  });
});
