import { describe, expect, test } from "vitest";
import { Vector3 } from "three";
import { kingsView } from "../../web/src/town/view.ts";
import { STATIONS, type Character, type House, type Lead, type Parcel } from "../../server/types.ts";
import type { Drawn, InPlaced } from "../../web/src/town/interior.ts";
import { keyOf, poseOf, type Spot } from "../../web/src/town/layout.ts";
import { furnitureOf, SEAT } from "../../web/src/town/room.ts";
import { colourFor, hatFor } from "../../web/src/town/kit/palette.ts";

const char = (id: string, over: Partial<Character> = {}): Character => ({ id, name: id, stage: "working", activity: null, step: null, ...over });
const lead = (id: string, over: Partial<Lead> = {}, subagents: Character[] = []): Lead => ({
  ...char(id), cwd: "/work/app", tty: null, termProgram: null, kind: "terminal", shortId: null, subagents, ...over,
});
const parcel = (number: number): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/${number}`, draft: false, checks: "none" });
const house = (leads: Lead[], over: Partial<House> = {}): House => ({ project: "alpha", cwd: "/work/alpha", leads, ...over });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

const load = () => import("../../web/src/town/interior.ts");
const of = <K extends InPlaced["kind"]>(all: InPlaced[], kind: K) => all.filter((p): p is Extract<InPlaced, { kind: K }> => p.kind === kind);

/** The places of a room just opened on `h`: everyone seated at once. */
const seated = async (h: House) => {
  const { interior, seatsAfter } = await load();
  return interior(h, seatsAfter(new Map(), h, 0));
};
/** A house whose lead a1 has `n` workers at each station, sent there by the phase file's `station`. */
const crowd = (n: number) => house([lead("a1", {}, STATIONS.flatMap((station) => Array.from({ length: n }, (_, i) => char(`${station}${i}`, { station }))))]);
/** `h` with three more leads, four in all. */
const withLeads = (h: House): House => ({ ...h, leads: [...h.leads, ...[2, 3, 4].map((i) => lead(`a${i}`))] });

type Box = { left: number; right: number; top: number; bottom: number };
/** Where `points` land in a `width` by `height` window (1440 by 900 unless given) from the king's place: their box, in pixels from its left and top. */
const onScreen = (points: Vector3[], width = 1440, height = 900): Box => {
  const { camera } = kingsView(width / height);
  const px = points.map((p) => p.clone().project(camera)).map((v) => ({ x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height }));
  return { left: Math.min(...px.map((p) => p.x)), right: Math.max(...px.map((p) => p.x)), top: Math.min(...px.map((p) => p.y)), bottom: Math.max(...px.map((p) => p.y)) };
};
/** A figure's size: about 0.6 across, its top a seated worker's head (its stool's seat and a tall animal), a standing worker's, or a lead's (a cat). */
const RADIUS = 0.3;
const TOP = { seated: SEAT + 1.5, standing: 1.5, lead: 1.45 };
/** The box of a figure standing on `at`, `tall` high, round as its body is, in a `width` by `height` window. */
const figureBox = (at: Spot, tall: number, width = 1440, height = 900) =>
  onScreen([0, tall].flatMap((y) => Array.from({ length: 8 }, (_, k) => new Vector3(at.x + RADIUS * Math.cos((k * Math.PI) / 4), y, at.z + RADIUS * Math.sin((k * Math.PI) / 4)))), width, height);
/** How far `at`, `y` up, is from the king's camera at 1440 by 900: the nearer figure is drawn in front. */
const depthOf = (at: Spot, y: number) => kingsView(1440 / 900).camera.position.distanceTo(new Vector3(at.x, y, at.z));
/** The share of box `a` that `boxes` cover together, sampled on a 40 by 40 grid. */
const coveredBy = (a: Box, boxes: Box[]) => {
  let hit = 0;
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < 40; j++) {
      const [x, y] = [a.left + ((i + 0.5) / 40) * (a.right - a.left), a.top + ((j + 0.5) / 40) * (a.bottom - a.top)];
      if (boxes.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)) hit++;
    }
  }
  return hit / 1600;
};
const inside = (b: Box, width: number, height: number) => b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height;
/** A house whose lead a1 has every station full to its last standing place, and `more` leads besides. */
const full = async (more = 0) => {
  const { STOOLS, standingRoom } = await load();
  const workers = STATIONS.flatMap((station) => Array.from({ length: STOOLS + standingRoom(station) }, (_, i) => char(`${station}${i}`, { station })));
  return house([lead("a1", {}, workers), ...Array.from({ length: more }, (_, i) => lead(`a${i + 2}`))]);
};
/** Whether a figure `half` wide each way and `tall` high, standing on `at`, is clear of the board's face from the king's place. */
const clearOfBoard = async (at: { x: number; z: number }, half: number, tall: number) => {
  const { BOARD, BOARD_HEIGHT, BOARD_SIZE } = await load();
  const [halfW, halfH] = [BOARD_SIZE.width / 2, BOARD_SIZE.height / 2];
  const board = onScreen([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => new Vector3(BOARD.x + sx * halfW, BOARD_HEIGHT + sy * halfH, BOARD.z)));
  const box = onScreen([-half, half].flatMap((dx) => [0, tall].flatMap((y) => [-half, half].map((dz) => new Vector3(at.x + dx, y, at.z + dz)))));
  return box.right <= board.left || box.left >= board.right || box.bottom <= board.top || box.top >= board.bottom;
};

describe("interior", () => {
  test("the_observer_is_always_placed_once_at_the_back_even_in_an_empty_house", async () => {
    const { OBSERVER } = await load();
    for (const h of [house([]), house([lead("a1", {}, [char("x1")])], { parcels: [parcel(1)] })]) {
      const observers = of(await seated(h), "observer");
      expect(observers).toHaveLength(1);
      expect(observers[0].at).toEqual(OBSERVER);
    }
  });

  test("leads_stand_at_the_front_in_the_house_colour_and_each_worker_sits_at_its_station_in_the_hat_for_its_role", async () => {
    const { FRONT, OBSERVER } = await load();
    const roles = ["implementer", "Plan", "code-reviewer", "statusline-setup"];
    const subs = roles.map((role, i) => char(`x${i}`, { role }));
    const all = await seated(house([lead("a1", {}, [...subs, char("untyped")]), lead("a2")]));

    const leads = of(all, "lead");
    expect(leads.map((l) => l.id).sort()).toEqual(["a1", "a2"]);
    for (const l of leads) {
      expect(l.colour).toBe(colourFor("alpha"));
      expect(dist(l.at, FRONT)).toBeLessThan(dist(l.at, OBSERVER));
    }
    const hats = of(all, "hat");
    expect(Object.fromEntries(hats.map((h) => [h.id, h.station]))).toEqual({ x0: "bench", x1: "planning", x2: "inspection", x3: "bench", untyped: "bench" });
    for (const h of hats) {
      expect(h.lead).toBe("a1");
      expect(h.colour).toBe(colourFor("alpha"));
      expect(h.standing, `${h.id} has a stool`).toBe(false);
    }
    expect(Object.fromEntries(hats.map((h) => [h.id, h.hat]))).toEqual({
      x0: hatFor("implementer"), x1: hatFor("Plan"), x2: hatFor("code-reviewer"), x3: hatFor("statusline-setup"), untyped: "cap",
    });
  });

  test("the_planning_table_the_bench_and_the_test_bench_line_the_right_wall_and_inspection_and_the_bookshelf_the_left_front_to_back", async () => {
    // Catches a station on the wrong wall or out of order.
    const hats = of(await seated(crowd(1)), "hat");
    const at = (station: string) => hats.find((h) => h.station === station)!.at;
    for (const station of ["planning", "bench", "test-bench"]) expect(at(station).x, station).toBeGreaterThan(0);
    for (const station of ["inspection", "bookshelf"]) expect(at(station).x, station).toBeLessThan(0);
    expect(at("planning").z).toBeLessThan(at("bench").z);
    expect(at("bench").z).toBeLessThan(at("test-bench").z);
    expect(at("inspection").z).toBeLessThan(at("bookshelf").z);
  });

  test("three_sit_in_a_row_on_the_wall_side_of_their_stations_furniture_and_every_place_keeps_two_units_clear_of_the_aisle", async () => {
    // Catches a worker between its furniture and the aisle (from the king's place it hides its work), a fourth worker squeezed
    // onto a stool, and a crowd that spills into the aisle the king walks up to the board.
    const { STOOLS, wallOf } = await load();
    const hats = of(await seated(crowd(9)), "hat");
    for (const station of STATIONS) {
      const here = hats.filter((h) => h.station === station);
      const sitting = here.filter((h) => !h.standing);
      expect(sitting.map((h) => h.id), station).toEqual(Array.from({ length: STOOLS }, (_, i) => `${station}${i}`));
      expect(new Set(sitting.map((h) => h.at.x)).size, `${station}'s stools are in a row along its wall`).toBe(1);
      const { x0, x1, z0, z1 } = furnitureOf(station);
      const wall = wallOf(station);
      for (const h of sitting) {
        expect(wall * h.at.x, `${h.id} sits on the wall side of its furniture`).toBeGreaterThan(Math.max(wall * x0, wall * x1));
        expect(h.at.z, `${h.id} sits behind its furniture`).toBeGreaterThan(z0);
        expect(h.at.z, `${h.id} sits behind its furniture`).toBeLessThan(z1);
      }
      for (const h of here) expect(Math.abs(h.at.x), `${h.id} keeps clear of the aisle`).toBeGreaterThanOrEqual(2);
    }
  });

  test("from_the_kings_place_at_1440_by_900_no_stations_furniture_is_more_than_half_hidden_by_its_seated_workers", async () => {
    // Catches workers sat between the camera and their work: from the king's place the bench, the shelf or the stand is hidden.
    const hats = of(await seated(crowd(3)), "hat");
    for (const station of STATIONS) {
      const { x0, x1, z0, z1, height } = furnitureOf(station);
      const furniture = onScreen([x0, x1].flatMap((x) => [0, height].flatMap((y) => [z0, z1].map((z) => new Vector3(x, y, z)))));
      const workers = hats.filter((h) => h.station === station).map((h) => figureBox(h.at, TOP.seated));
      expect(workers, station).toHaveLength(3);
      expect(coveredBy(furniture, workers), `${station}'s furniture hidden`).toBeLessThanOrEqual(0.5);
    }
  });

  test("from_the_kings_place_each_bookshelf_reader_standing_shows_more_than_half_beside_the_seated_ones", async () => {
    // Catches readers standing behind the seated ones, where only their hats show and a hover finds a seated one.
    const { standingRoom } = await load();
    const hats = of(await seated(await full()), "hat");
    const sitting = hats.filter((h) => !h.standing);
    const readers = hats.filter((h) => h.station === "bookshelf" && h.standing);
    expect(readers).toHaveLength(standingRoom("bookshelf"));
    for (const r of readers) {
      const nearer = sitting.filter((h) => depthOf(h.at, 1) < depthOf(r.at, 1)).map((h) => figureBox(h.at, TOP.seated));
      expect(coveredBy(figureBox(r.at, TOP.standing), nearer), `${r.id} at ${r.at.x}, ${r.at.z}`).toBeLessThan(0.5);
    }
  });

  test("a_done_subagent_is_not_placed_and_a_lead_missing_from_the_house_is_not_placed", async () => {
    const before = await seated(house([lead("a1", {}, [char("x1"), char("x2")]), lead("a2")]));
    expect(of(before, "hat").map((h) => h.id).sort()).toEqual(["x1", "x2"]);
    const after = await seated(house([lead("a1", {}, [char("x1"), char("x2", { stage: "done" })])]));
    expect(of(after, "hat").map((h) => h.id)).toEqual(["x1"]);
    expect(of(after, "lead").map((l) => l.id)).toEqual(["a1"]);
  });

  test("a_waiting_or_stuck_subagent_and_lead_carry_the_pose_the_town_gives_them", async () => {
    const asking = char("x1", { stage: "needs_you", needs: "permission", since: 5 });
    const stuck = char("x2", { stage: "needs_you", needs: "stuck", reason: "rate limit", since: 6 });
    const all = await seated(house([lead("a1", { stage: "needs_you", needs: "question", since: 4 }, [asking, stuck, char("x3")])]));
    const pose = (id: string) => (of(all, "hat").find((h) => h.id === id) ?? of(all, "lead").find((l) => l.id === id))!.pose;
    expect(pose("x1")).toBe(poseOf(asking));
    expect(pose("x2")).toBe("stuck");
    expect(pose("x3")).toBe("work");
    expect(pose("a1")).toBe("queue");
    expect(new Set([pose("x1"), pose("x2"), pose("x3")]).size, "the three poses differ").toBe(3);
  });

  test("each_open_parcel_has_a_place_for_its_coin_and_its_button_but_no_spot_on_the_floor", async () => {
    // Catches a parcel drawn on the floor: an open PR is a coin on the board, and its place is only what picks it.
    const parcels = of(await seated(house([lead("a1")], { parcels: [parcel(7), parcel(5), parcel(3), parcel(2), parcel(1)] })), "parcel");
    expect(parcels.map((p) => p.number).sort()).toEqual([1, 2, 3, 5, 7]);
    for (const p of parcels) {
      expect(p.cwd).toBe("/work/alpha");
      expect(p, "no floor place").not.toHaveProperty("at");
    }
  });

  test("the_first_two_leads_stand_side_by_side_at_the_front_left_the_third_between_and_behind_them_and_later_ones_again_a_little_off", async () => {
    // Catches leads off the front left (spec 6's place), a third lead in line behind another (it would hide it), and a fourth
    // exactly on the first's spot.
    const { BOARD_SIZE } = await load();
    const leads = of(await seated(house(Array.from({ length: 6 }, (_, i) => lead(`a${i}`)))), "lead");
    for (const l of leads) expect(l.at.x, l.id).toBeLessThan(-BOARD_SIZE.width / 2);
    const [a0, a1, a2, a3, a4, a5] = leads.map((l) => l.at);
    expect(a1.z).toBe(a0.z);
    expect(a0.x - a1.x).toBeGreaterThan(0.6);
    expect(a2.z).toBeGreaterThan(a0.z);
    expect(a2.x).toBeLessThan(a0.x);
    expect(a2.x).toBeGreaterThan(a1.x);
    for (const [later, first] of [[a3, a0], [a4, a1], [a5, a2]]) {
      expect(dist(later, first), "near its first place").toBeLessThan(0.5);
      expect(dist(later, first), "never on it").toBeGreaterThan(0.1);
    }
  });

  test("from_the_kings_place_no_lead_covers_the_board_for_one_to_six_leads", async () => {
    // Catches a lead's place that puts its figure in front of the board's picture, however many leads there are.
    for (let n = 1; n <= 6; n++) {
      for (const l of of(await seated(house(Array.from({ length: n }, (_, i) => lead(`a${i}`)))), "lead")) {
        // A lead's figure: about a metre wide and two and a half tall, standing on its place.
        expect(await clearOfBoard(l.at, 0.5, 2.5), `${l.id} of ${n} stands clear of the board`).toBe(true);
      }
    }
  });

  test("from_the_kings_place_at_1440_by_900_every_worker_and_lead_is_in_view_with_nine_at_each_station_and_four_leads", async () => {
    // Catches a station, or a crowd's standing row, outside the picture, where nobody working there is ever seen.
    for (const p of await seated(withLeads(crowd(9)))) {
      if (p.kind !== "hat" && p.kind !== "lead") continue;
      const tall = p.kind === "lead" ? 2.3 : p.standing ? 1.7 : 1.4;
      const seen = onScreen([new Vector3(p.at.x, 0, p.at.z), new Vector3(p.at.x, tall, p.at.z)]);
      expect(seen.left >= 0 && seen.right <= 1440 && seen.top >= 0 && seen.bottom <= 900, `${p.id} at ${p.at.x}, ${p.at.z}`).toBe(true);
    }
  });

  test("from_the_kings_place_no_worker_seated_or_standing_covers_the_board_with_nine_at_each_station", async () => {
    // Catches a stool or a standing row whose figure hides part of the board's picture.
    const covering = [];
    for (const p of of(await seated(crowd(9)), "hat")) {
      // A worker's figure: about 0.6 across, 1.4 tall seated and 1.7 standing.
      if (!(await clearOfBoard(p.at, 0.3, p.standing ? 1.7 : 1.4))) covering.push(`${p.id} at ${p.at.x}, ${p.at.z}`);
    }
    expect(covering).toEqual([]);
  });

  test("no_two_places_are_closer_than_half_a_unit_with_three_leads_and_every_station_full_to_its_last_standing_place", async () => {
    // Catches a lead on a stander's spot, a stander squeezed against a stool, and two standing places that touch.
    const all = (await seated(await full(2))).filter((p) => p.kind === "lead" || p.kind === "hat");
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(i + 1)) expect(dist(a.at, b.at), `${keyOf(a)} and ${keyOf(b)}`).toBeGreaterThanOrEqual(0.5 - 1e-9);
    }
  });

  test("past_its_standing_places_a_crowd_stands_again_a_little_off_them_never_on_another_and_so_do_leads_past_three", async () => {
    const crowded = withLeads(crowd(9));
    const all = await seated({ ...crowded, leads: [...crowded.leads, lead("a5"), lead("a6")], parcels: [1, 2, 3, 4, 5, 6, 7, 8].map(parcel) });
    expect(all.length).toBe(1 + 6 + 45 + 8);
    const standing = all.filter((p): p is Exclude<InPlaced, { kind: "parcel" }> => p.kind !== "parcel");
    for (const [i, a] of standing.entries()) {
      for (const b of standing.slice(i + 1)) expect(dist(a.at, b.at), `${keyOf(a)} and ${keyOf(b)} stand apart`).toBeGreaterThan(0.3);
    }
  });

  test("from_the_kings_place_no_other_figure_is_drawn_over_a_leads_body_with_one_to_three_leads_and_every_station_full", async () => {
    // Catches a worker or a stander between the camera and a lead, where a click on the lead picks it instead.
    for (let n = 1; n <= 3; n++) {
      const figures = (await seated(await full(n - 1))).filter((p) => p.kind === "lead" || p.kind === "hat");
      for (const l of figures.filter((p) => p.kind === "lead")) {
        const point = onScreen([new Vector3(l.at.x, TOP.lead / 2, l.at.z)]);
        const over = figures.filter((p) => p !== l && depthOf(p.at, 1) < depthOf(l.at, 1)).filter((p) => {
          const b = figureBox(p.at, p.kind === "lead" ? TOP.lead : p.standing ? TOP.standing : TOP.seated);
          return point.left >= b.left && point.left <= b.right && point.top >= b.top && point.top <= b.bottom;
        });
        expect(over.map(keyOf), `${l.id} of ${n}`).toEqual([]);
      }
    }
  });

  test("from_the_kings_place_in_a_1024_by_768_window_every_lead_seat_and_first_standing_place_is_in_view", async () => {
    // Catches a narrow window that keeps the board in view but cuts off the stations at its sides (CI's screen is 1024 by 768).
    for (const [width, height] of [[1024, 768], [1280, 720], [1440, 900]]) {
      for (const p of await seated(await full(2))) {
        if (p.kind !== "hat" && p.kind !== "lead") continue;
        const box = figureBox(p.at, p.kind === "lead" ? TOP.lead : p.standing ? TOP.standing : TOP.seated, width, height);
        expect(inside(box, width, height), `${keyOf(p)} at ${p.at.x}, ${p.at.z} in ${width} by ${height}`).toBe(true);
      }
    }
  });

  test("the_same_house_and_seats_give_the_same_places_on_every_call", async () => {
    const { interior, seatsAfter } = await load();
    const h = house([lead("a1", {}, [char("x1", { role: "Plan" }), char("x2")]), lead("a2")], { parcels: [parcel(2), parcel(1)] });
    const seats = seatsAfter(new Map(), h, 0);
    expect(interior(h, seats)).toEqual(interior(structuredClone(h), structuredClone(seats)));
    expect(interior(h, seats)).toEqual(interior(h, seats));
  });
});

describe("wantedStation", () => {
  test("the_real_agent_types_sit_at_their_stations_by_the_role_table", async () => {
    // Catches a type sent to the wrong station: a case-folded exact name, a plugin type matched whole, an unknown type with no station.
    const { wantedStation } = await load();
    const want = {
      implementer: "bench", "test-writer": "test-bench",
      explorer: "bookshelf", Explore: "bookshelf", "web-fetch": "bookshelf", "cite-check": "bookshelf", "claude-code-guide": "bookshelf",
      Plan: "planning", "ui-reviewer": "inspection", "workflow:simplifier": "inspection", "qa-spec": "inspection", "Code-Review": "inspection",
      "workflow:merger": "bench", "general-purpose": "bench", claude: "bench", twin: "bench", "statusline-setup": "bench", "made-up-type": "bench",
      explore: "bench", plan: "bench", constructor: "bench",
    };
    expect(Object.fromEntries(Object.keys(want).map((role) => [role, wantedStation(char("x", { role }))]))).toEqual(want);
    expect(wantedStation(char("x")), "no type").toBe("bench");
  });

  test("the_servers_station_comes_first_then_the_implementers_last_edit", async () => {
    // Catches a phase file's station ignored, or an implementer that never moves to the test bench.
    const { wantedStation } = await load();
    expect(wantedStation(char("x", { role: "twin", station: "inspection" }))).toBe("inspection");
    expect(wantedStation(char("x", { role: "implementer", edit: "test", station: "planning" }))).toBe("planning");
    expect(wantedStation(char("x", { role: "implementer", edit: "test" }))).toBe("test-bench");
    expect(wantedStation(char("x", { role: "workflow:implementer", edit: "test" }))).toBe("test-bench");
    expect(wantedStation(char("x", { role: "implementer", edit: "code" }))).toBe("bench");
    expect(wantedStation(char("x", { role: "test-writer", edit: "code" })), "only the implementer moves by its edit").toBe("test-bench");
    expect(wantedStation(char("x", { role: "general-purpose", edit: "test" }))).toBe("bench");
  });
});

describe("seatsAfter", () => {
  const T = 1_000_000;
  const at = (role: string, n: number, over: Partial<Character> = {}) => Array.from({ length: n }, (_, i) => char(`${role}${i}`, { role, ...over }));
  const room = (...subs: Character[]) => house([lead("a1", {}, subs)]);

  test("the_first_seating_seats_everyone_at_its_station_in_house_order_from_now", async () => {
    const { seatsAfter } = await load();
    const seats = seatsAfter(new Map(), house([lead("a1", {}, [char("b0"), char("p0", { role: "Plan" })]), lead("a2", {}, [char("b1"), char("gone", { stage: "done" })])]), T);
    expect(Object.fromEntries(seats)).toEqual({
      b0: { station: "bench", index: 0, since: T }, p0: { station: "planning", index: 0, since: T }, b1: { station: "bench", index: 1, since: T },
    });
  });

  test("a_worker_whose_id_is_an_objects_own_key_name_gets_its_seat_like_any_other", async () => {
    // Catches seats kept in a plain object, where an id such as `__proto__` sets its prototype instead of a seat, and the next
    // comer takes its stool.
    const { seatsAfter, interior } = await load();
    const h = room(char("__proto__", { role: "Plan" }), char("constructor", { role: "Plan" }), char("x", { role: "Plan" }));
    const seats = seatsAfter(new Map(), h, T);
    expect(of(interior(h, seats), "hat").map((p) => [p.id, p.station, p.standing])).toEqual([["__proto__", "planning", false], ["constructor", "planning", false], ["x", "planning", false]]);
    expect(new Set([...seats.values()].map((s) => s.index)).size).toBe(3);
  });

  test("a_leaver_is_dropped_at_once_nobody_shifts_up_and_the_next_comer_fills_the_gap", async () => {
    // Catches a crowd that shuffles along when a neighbour leaves, or a newcomer that stands while a stool is free.
    const { seatsAfter } = await load();
    const [b0, b1, b2] = at("general-purpose", 3);
    const first = seatsAfter(new Map(), room(b0, b1, b2), T);
    const after = seatsAfter(first, room(b0, b2), T + 1);
    expect(Object.fromEntries(after)).toEqual({ [b0.id]: first.get(b0.id), [b2.id]: first.get(b2.id) });
    const comer = char("new", { role: "claude" });
    expect(seatsAfter(after, room(b0, b2, comer), T + 2).get("new")).toEqual({ station: "bench", index: 1, since: T + 2 });
  });

  test("the_next_comer_at_a_full_station_stands_in_a_row_past_its_furniture", async () => {
    const { seatsAfter, STOOLS } = await load();
    const crowd = at("Explore", STOOLS + 2);
    const seats = seatsAfter(new Map(), room(...crowd), T);
    expect(crowd.map((c) => seats.get(c.id)!.index)).toEqual(Array.from({ length: STOOLS + 2 }, (_, i) => i));
    expect(seatsAfter(seats, room(...crowd, char("late", { role: "explorer" })), T + 5).get("late")!.index).toBe(STOOLS + 2);
  });

  test("a_worker_whose_station_changes_stays_for_its_20_s_then_moves_to_the_lowest_free_index_there", async () => {
    // Catches a worker that jumps at once on every edit, or one that never moves.
    const { seatsAfter, MIN_STAY_MS } = await load();
    expect(MIN_STAY_MS).toBe(20_000);
    const tester = char("t0", { role: "test-writer" });
    const coder = char("i0", { role: "implementer", edit: "code" });
    const first = seatsAfter(new Map(), room(tester, coder), T);
    const testing = { ...coder, edit: "test" as const };
    const early = seatsAfter(first, room(tester, testing), T + MIN_STAY_MS - 1);
    expect(early.get("i0")).toEqual({ station: "bench", index: 0, since: T });
    const moved = seatsAfter(early, room(tester, testing), T + MIN_STAY_MS);
    expect(moved.get("i0")).toEqual({ station: "test-bench", index: 1, since: T + MIN_STAY_MS });
    expect(moved.get("t0")).toEqual(first.get("t0"));
  });

  test("only_the_newest_wanted_station_counts_while_a_worker_waits", async () => {
    // Catches a worker that walks to a station it has already left behind.
    const { seatsAfter, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    let seats = seatsAfter(new Map(), room(coder), T);
    seats = seatsAfter(seats, room({ ...coder, edit: "test" }), T + 5000);
    seats = seatsAfter(seats, room(coder), T + 10_000);
    expect(seatsAfter(seats, room(coder), T + MIN_STAY_MS + 1).get("i0")).toEqual({ station: "bench", index: 0, since: T });
  });

  test("an_asking_or_stuck_worker_never_moves_and_moves_at_once_when_it_works_again_after_its_20_s", async () => {
    // Catches an asker or a stuck worker that is somewhere else when the user comes to help.
    const { seatsAfter, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    const first = seatsAfter(new Map(), room(coder), T);
    for (const over of [{ stage: "needs_you" as const, needs: "permission", since: T }, { stage: "needs_you" as const, needs: "stuck", reason: "rate limit", since: T }]) {
      const waiting = seatsAfter(first, room({ ...coder, edit: "test", ...over }), T + 60_000);
      expect(waiting.get("i0"), over.needs).toEqual(first.get("i0"));
      expect(seatsAfter(waiting, room({ ...coder, edit: "test" }), T + 61_000).get("i0")).toEqual({ station: "test-bench", index: 0, since: T + 61_000 });
    }
    expect(seatsAfter(first, room({ ...coder, edit: "test" }), T + MIN_STAY_MS - 1).get("i0")).toEqual(first.get("i0"));
  });
});

describe("nextMoveAt", () => {
  const T = 1_000_000;
  test("is_when_the_first_waiting_move_comes_due_and_infinity_with_none", async () => {
    // Catches a room that never draws again when a move comes due, so the worker stays put until the next state frame.
    const { seatsAfter, nextMoveAt, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    const other = char("i1", { role: "implementer", edit: "code" });
    const later = seatsAfter(seatsAfter(new Map(), house([lead("a1", {}, [coder])]), T), house([lead("a1", {}, [coder, other])]), T + 3000);
    const calm = house([lead("a1", {}, [coder, other])]);
    expect(nextMoveAt(later, calm, T + 4000)).toBe(Infinity);
    const both = house([lead("a1", {}, [{ ...coder, edit: "test" }, { ...other, edit: "test" }])]);
    expect(nextMoveAt(later, both, T + 4000)).toBe(T + MIN_STAY_MS);
    const asking = house([lead("a1", {}, [{ ...coder, edit: "test", stage: "needs_you", needs: "permission", since: T }])]);
    expect(nextMoveAt(later, asking, T + 4000), "an asker waits for its answer, not the clock").toBe(Infinity);
  });
});

describe("drawn", () => {
  const leadAt = (id: string, x: number): InPlaced => ({ kind: "lead", id, colour: "#abc", pose: "work", at: { x, z: -3 }, place: "desk", facing: 0 });
  const hatAt = (id: string, x: number): InPlaced => ({ kind: "hat", id, lead: "a1", colour: "#abc", animal: "beaver", hat: "cap", clothes: [], pose: "work", at: { x, z: 1 }, station: "bench", standing: false });
  const parcelAt = (number: number): InPlaced => ({ kind: "parcel", cwd: "/work/alpha", number });
  const observer: InPlaced = { kind: "observer", at: { x: 0, z: 5.2 } };
  const idsOf = (all: InPlaced[]) => all.map((p) => (p.kind === "lead" || p.kind === "hat" ? p.id : p.kind)).sort();
  const figure = (all: Drawn[], id: string) => all.find((p): p is Extract<Drawn, { kind: "lead" | "hat" }> => (p.kind === "lead" || p.kind === "hat") && p.id === id);

  /** Nobody is still walking off. */
  const none = () => false;

  test("everyone_placed_is_drawn_at_their_place_and_nobody_is_marked_leaving", async () => {
    const { drawn } = await load();
    const placed = [leadAt("a1", 0), hatAt("x1", -1), parcelAt(3), observer];
    const out = drawn([], placed, 1000, none);
    expect(out).toEqual(placed);
    expect(out.some((p) => "leftAt" in p && p.leftAt !== undefined)).toBe(false);
  });

  test("a_figure_that_left_is_kept_where_it_stood_marked_with_the_time_it_first_left", async () => {
    // It walks from there to the door, so it must not jump to the door at once.
    const { drawn } = await load();
    const first = drawn([], [leadAt("a1", 0), hatAt("x1", -1), observer], 1000, none);
    const out = drawn(first, [leadAt("a1", 0), observer], 5000, none);
    const gone = figure(out, "x1")!;
    expect(gone, "the hat is still drawn").toBeDefined();
    expect(gone.at).toEqual({ x: -1, z: 1 });
    expect(gone.kind).toBe("hat");
    expect(gone.leftAt).toBe(5000);
    expect(figure(out, "a1")!.leftAt).toBeUndefined();

    // A lead leaves the same way.
    const led = drawn(drawn([], [leadAt("a1", 0), leadAt("a2", 1.5)], 0, none), [leadAt("a1", 0)], 10, none);
    expect(figure(led, "a2")!.at).toEqual({ x: 1.5, z: -3 });
    expect(figure(led, "a2")!.leftAt).toBe(10);
  });

  test("a_leaver_keeps_its_first_leftAt_while_its_walk_goes_and_is_dropped_when_it_is_over_however_long_that_takes", async () => {
    // Catches a leaver dropped by a clock of its own (it was LEAVE_MS) before it reaches the door, or kept after.
    const { drawn } = await load();
    const placed = [leadAt("a1", 0), observer];
    const leaving = drawn(drawn([], [...placed, hatAt("x1", -1)], 0, none), placed, 10_000, none);
    expect(figure(leaving, "x1")!.leftAt).toBe(10_000);
    const walking = (key: string) => key === "character:x1";
    const later = drawn(leaving, placed, 10_000 + 60_000, walking);
    expect(figure(later, "x1")!.leftAt, "the earlier leftAt is kept, a minute on").toBe(10_000);
    expect(idsOf(drawn(later, placed, 10_000 + 60_001, none)), "gone once its walk is over").toEqual(["a1", "observer"]);
    expect(idsOf(drawn(leaving, placed, 10_001, none)), "gone when no walk is going for it").toEqual(["a1", "observer"]);
  });

  test("a_figure_that_comes_back_while_leaving_is_drawn_at_its_place_and_no_longer_marked_leaving", async () => {
    const { drawn } = await load();
    const desk = hatAt("x1", -1);
    const leaving = drawn(drawn([], [desk], 0, none), [], 100, none);
    expect(figure(leaving, "x1")!.leftAt).toBe(100);
    const back = drawn(leaving, [desk], 200, none);
    expect(back).toEqual([desk]);
    expect(figure(back, "x1")!.leftAt).toBeUndefined();
  });

  test("a_parcel_and_the_observer_that_are_no_longer_placed_are_dropped_at_once", async () => {
    const { drawn } = await load();
    const before = drawn([], [leadAt("a1", 0), parcelAt(3), observer], 0, none);
    expect(idsOf(drawn(before, [leadAt("a1", 0)], 1, none))).toEqual(["a1"]);
  });

  test("drawn_is_pure_the_same_inputs_give_the_same_output_and_the_inputs_are_left_alone", async () => {
    const { drawn } = await load();
    const before = drawn([], [leadAt("a1", 0), hatAt("x1", -1), hatAt("x2", 1), observer], 0, none);
    const placed = [leadAt("a1", 0), hatAt("x2", 1), observer];
    const [b, p] = [structuredClone(before), structuredClone(placed)];
    const once = drawn(before, placed, 500, none);
    expect(drawn(before, placed, 500, none)).toEqual(once);
    expect(before).toEqual(b);
    expect(placed).toEqual(p);
  });
});
