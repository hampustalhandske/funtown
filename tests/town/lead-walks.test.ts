import { describe, expect, test } from "vitest";
import { STATIONS } from "../../server/types.ts";
import { BOARD, BOARD_SIZE, DOOR, LEDGE, LEDGE_Z, STOOLS, leadSpot, placeOf, standingRoom, type Drawn } from "../../web/src/town/interior.ts";
import { BOARD_EDGE } from "../../web/src/town/lead-draw.ts";
import { leadPlaceAt, type LeadPlace } from "../../web/src/town/lead-places.ts";
import { DESK, DESK_BEHIND, furnitureOf } from "../../web/src/town/room.ts";
import { LANE_Z, leadInRoute, leadOutRoute, leadRoute, roomWalksAfter } from "../../web/src/town/room-walks.ts";
import { WALK_SPEED } from "../../web/src/town/folk.ts";
import { gaitOf, routeLength, stepOf, walkEnd } from "../../web/src/town/walk.ts";
import type { Spot } from "../../web/src/town/layout.ts";
import { samples } from "./fixtures.ts";

/** Every place a lead has that the routes are made for: the first eight desks, five watch spots, the table's first two places and the board's edge. */
const PLACES: { name: string; at: Spot }[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ name: `desk ${i}`, at: leadSpot(i) })),
  ...(["watch", "table"] as LeadPlace[]).flatMap((place) => Array.from({ length: place === "watch" ? 5 : 2 }, (_, k) => ({ name: `${place} ${k}`, at: leadPlaceAt(place, k, 0).at }))),
  { name: "board edge", at: BOARD_EDGE },
];
/** How near a walker's middle may come to a piece of furniture. */
const CLEAR = 0.1;
type Rect = { x0: number; x1: number; z0: number; z1: number };
const around = (x: number, z: number, half: number, halfZ = half): Rect => ({ x0: x - half, x1: x + half, z0: z - halfZ, z1: z + halfZ });
/** The ground nobody walks through: the desks, each station's furniture and stools, and the board's ledge. */
const FOOTPRINTS: Rect[] = [
  ...[0, 1].map((i) => around(leadSpot(i).x, leadSpot(i).z - DESK_BEHIND, DESK.width / 2, DESK.depth / 2)),
  ...STATIONS.flatMap((s) => [furnitureOf(s), ...Array.from({ length: STOOLS }, (_, i) => around(placeOf(s, i).at.x, placeOf(s, i).at.z, 0.18))]),
  around(BOARD.x, LEDGE_Z, (BOARD_SIZE.width + 0.1) / 2, LEDGE.depth / 2),
];
/** Where workers stand when a station's stools are full: a lead's walk between its places keeps clear of these too. */
const STANDING: Rect[] = STATIONS.flatMap((s) => Array.from({ length: standingRoom(s) }, (_, k) => around(placeOf(s, STOOLS + k).at.x, placeOf(s, STOOLS + k).at.z, 0.15)));
const inRect = (s: Spot, r: Rect, margin: number) => s.x > r.x0 - margin && s.x < r.x1 + margin && s.z > r.z0 - margin && s.z < r.z1 + margin;

describe("leadRoute", () => {
  test("a_route_starts_and_ends_where_asked_and_a_walk_from_a_place_to_itself_goes_nowhere", () => {
    const [from, to] = [leadSpot(0), leadPlaceAt("table", 0, 0).at];
    const route = leadRoute(from, to);
    expect(route[0]).toEqual(from);
    expect(route[route.length - 1]).toEqual(to);
    expect(routeLength(leadRoute(from, from))).toBe(0);
  });

  test("a_route_goes_out_to_the_lane_in_front_of_the_ledge_and_the_desks_along_it_and_in", () => {
    // Catches a walk that cuts across the room, or along a lane the desks or the table stand in.
    const route = leadRoute(leadPlaceAt("watch", 0, 0).at, leadPlaceAt("table", 0, 0).at);
    expect(route.map((s) => s.z)).toEqual([leadPlaceAt("watch", 0, 0).at.z, LANE_Z, LANE_Z, leadPlaceAt("table", 0, 0).at.z]);
    expect(LANE_Z).toBeGreaterThan(LEDGE_Z + LEDGE.depth / 2 + CLEAR);
    expect(LANE_Z).toBeGreaterThan(leadSpot(0).z - DESK_BEHIND + DESK.depth / 2 + CLEAR);
    expect(LANE_Z).toBeLessThan(furnitureOf("planning").z0 - CLEAR);
  });

  test("between_any_two_lead_places_the_route_keeps_clear_of_every_footprint", () => {
    for (const a of PLACES) {
      for (const b of PLACES) {
        const walls = [...FOOTPRINTS, ...STANDING];
        // The places a walker sits or stands on are the ends of its walk, which a footprint's margin may reach.
        for (const s of samples(leadRoute(a.at, b.at))) for (const r of walls) if (inRect(s, r, CLEAR) && !inRect(a.at, r, 0) && !inRect(b.at, r, 0)) expect.fail(`${a.name} to ${b.name} goes through (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`);
      }
    }
  });

  test("no_lead_place_lies_behind_the_planning_stools_so_every_walk_between_places_takes_the_lane", () => {
    // Catches a place by the side wall past the table's stools, which the lane would reach only by passing the workers there.
    const stools = Array.from({ length: STOOLS }, (_, i) => placeOf("planning", i).at.x);
    for (const { name, at } of PLACES) expect(at.x, name).toBeLessThan(Math.min(...stools));
    const [desk, table] = [leadSpot(0), leadPlaceAt("table", 1, 0).at];
    expect(leadRoute(desk, table).map((s) => s.z)).toEqual([desk.z, LANE_Z, LANE_Z, table.z]);
  });

  test("from_the_door_to_every_lead_place_and_back_the_door_route_keeps_clear_of_every_footprint", () => {
    // A lead comes in and leaves by the corridor along the right wall to the lane, so no place needs a way in at its own depth between the stools.
    for (const { name, at } of PLACES) {
      for (const [route, label] of [[leadInRoute(at), "from"], [leadOutRoute(at), "to"]] as const) {
        expect(route[label === "from" ? 0 : route.length - 1], `${name} ${label} the door`).toEqual(DOOR);
        for (const s of samples(route)) for (const r of FOOTPRINTS) if (inRect(s, r, CLEAR) && !inRect(at, r, 0)) expect.fail(`${name} ${label} the door goes through (${s.x.toFixed(2)}, ${s.z.toFixed(2)})`);
      }
    }
  });
});

describe("roomWalksAfter, for leads", () => {
  const lead = (at: Spot, over: Partial<Extract<Drawn, { kind: "lead" }>> = {}): Drawn => ({ kind: "lead", id: "a1", colour: "#abc", pose: "work", at, place: "desk", facing: 0, ...over });
  const observer: Drawn = { kind: "observer", at: { x: 0, z: 3.4 } };
  const [desk, watch] = [leadSpot(0), leadPlaceAt("watch", 0, 0).at];
  const KEY = "character:a1";

  test("a_lead_that_moves_between_places_walks_the_front_lane_at_the_towns_pace", () => {
    const walks = roomWalksAfter(new Map(), [lead(desk), observer], [lead(watch, { place: "watch" }), observer], 4000);
    const walk = walks.get(KEY)!;
    expect(walk.route).toEqual(leadRoute(desk, watch));
    expect(walk.speed).toBe(WALK_SPEED);
    expect(walk.startedAt).toBe(4000);
    expect(walkEnd(walk)).toBeCloseTo(4000 + (routeLength(walk.route) / WALK_SPEED) * 1000);
  });

  test("a_lead_sent_on_again_mid_walk_goes_by_the_lane_from_where_it_is", () => {
    const first = roomWalksAfter(new Map(), [lead(desk), observer], [lead(watch, { place: "watch" }), observer], 0);
    const here = stepOf(first.get(KEY)!, 1000);
    const back = roomWalksAfter(first, [lead(watch, { place: "watch" }), observer], [lead(desk), observer], 1000).get(KEY)!;
    expect(back.route[0]).toMatchObject({ x: here.x, z: here.z });
    expect(back.route.slice(1)).toEqual(leadRoute({ x: here.x, z: here.z }, desk).slice(1));
  });

  test("a_lead_that_comes_in_walks_from_the_door_and_one_that_leaves_to_it_by_the_corridor_and_the_lane", () => {
    const comes = roomWalksAfter(new Map(), [observer], [lead(watch, { place: "watch" }), observer], 0).get(KEY)!;
    expect(comes.route).toEqual(leadInRoute(watch));
    const gone = roomWalksAfter(new Map(), [lead(watch, { place: "watch" }), observer], [lead(watch, { place: "watch", leftAt: 9 }), observer], 9).get(KEY)!;
    expect(gone.route).toEqual(leadOutRoute(watch));
  });

  test("a_lead_redirected_on_its_way_in_from_the_door_goes_on_by_the_corridor_and_the_lane", () => {
    // Catches a lead taken off the corridor along the side wall straight over the stations' furniture.
    const first = roomWalksAfter(new Map(), [observer], [lead(watch, { place: "watch" }), observer], 0);
    const here = stepOf(first.get(KEY)!, 1000);
    const next = roomWalksAfter(first, [lead(watch, { place: "watch" }), observer], [lead(desk), observer], 1000).get(KEY)!;
    expect(next.route).toEqual(leadRoute({ x: here.x, z: here.z }, desk));
    for (const s of samples(next.route)) for (const r of FOOTPRINTS) expect(inRect(s, r, CLEAR), `(${s.x.toFixed(2)}, ${s.z.toFixed(2)})`).toBe(false);
    expect(gaitOf(first, KEY, 1000)).toBeDefined();
  });
});
