import { describe, expect, test } from "vitest";
import { Vector3 } from "three";
import { kingsView } from "../../web/src/town/view.ts";
import type { Character, House, Lead, Parcel } from "../../server/types.ts";
import type { Drawn, InPlaced } from "../../web/src/town/interior.ts";
import { keyOf, poseOf } from "../../web/src/town/layout.ts";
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
  return interior(h, seatsAfter({}, h, 0));
};
const STATIONS = ["bench", "test-bench", "bookshelf", "inspection", "planning"] as const;
/** A house whose lead a1 has `n` workers at each station, sent there by the phase file's `station`. */
const crowd = (n: number) => house([lead("a1", {}, STATIONS.flatMap((station) => Array.from({ length: n }, (_, i) => char(`${station}${i}`, { station }))))]);
/** `h` with three more leads, four in all. */
const withLeads = (h: House): House => ({ ...h, leads: [...h.leads, ...[2, 3, 4].map((i) => lead(`a${i}`))] });

/** Where `points` land in a 1440 by 900 window from the king's place: their box, in pixels from its left and top. */
const onScreen = (points: Vector3[]) => {
  const { camera } = kingsView(1440 / 900);
  const px = points.map((p) => p.clone().project(camera)).map((v) => ({ x: ((v.x + 1) / 2) * 1440, y: ((1 - v.y) / 2) * 900 }));
  return { left: Math.min(...px.map((p) => p.x)), right: Math.max(...px.map((p) => p.x)), top: Math.min(...px.map((p) => p.y)), bottom: Math.max(...px.map((p) => p.y)) };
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

  test("the_bench_and_test_bench_line_the_left_wall_and_the_bookshelf_inspection_and_planning_table_the_right_front_to_back", async () => {
    // Catches a station on the wrong wall or out of order.
    const hats = of(await seated(crowd(1)), "hat");
    const at = (station: string) => hats.find((h) => h.station === station)!.at;
    for (const station of ["bench", "test-bench"]) expect(at(station).x, station).toBeLessThan(0);
    for (const station of ["bookshelf", "inspection", "planning"]) expect(at(station).x, station).toBeGreaterThan(0);
    expect(at("bench").z).toBeLessThan(at("test-bench").z);
    expect(at("bookshelf").z).toBeLessThan(at("inspection").z);
    expect(at("inspection").z).toBeLessThan(at("planning").z);
  });

  test("three_sit_along_a_stations_wall_and_the_rest_stand_behind_them_toward_the_aisle_two_units_clear_of_its_middle", async () => {
    // Catches a crowd that spills into the aisle the king walks up to the board, or a fourth worker squeezed onto a stool.
    const { STOOLS } = await load();
    const hats = of(await seated(crowd(15)), "hat");
    for (const station of STATIONS) {
      const here = hats.filter((h) => h.station === station);
      const [sitting, standing] = [here.filter((h) => !h.standing), here.filter((h) => h.standing)];
      expect(sitting.map((h) => h.id), station).toEqual(Array.from({ length: STOOLS }, (_, i) => `${station}${i}`));
      expect(new Set(sitting.map((h) => h.at.x)).size, `${station}'s stools are along its wall`).toBe(1);
      if (station !== "bookshelf") {
        for (const h of standing) expect(Math.abs(h.at.x), `${h.id} stands nearer the aisle`).toBeLessThan(Math.abs(sitting[0].at.x));
      }
      for (const h of here) expect(Math.abs(h.at.x), `${h.id} keeps clear of the aisle`).toBeGreaterThanOrEqual(2);
    }
  });

  test("the_bookshelfs_crowd_stands_in_the_front_right_corner_beside_the_board_ahead_of_its_stools", async () => {
    // Catches the bookshelf's crowd standing toward the aisle, where from the king's place it hides the board's lower right corner.
    const { BOARD, BOARD_SIZE, STOOLS } = await load();
    const here = of(await seated(crowd(9)), "hat").filter((h) => h.station === "bookshelf");
    const front = Math.min(...here.filter((h) => !h.standing).map((h) => h.at.z));
    expect(here.filter((h) => h.standing)).toHaveLength(9 - STOOLS);
    for (const h of here.filter((h) => h.standing)) {
      expect(h.at.x, `${h.id} right of the board`).toBeGreaterThan(BOARD.x + BOARD_SIZE.width / 2);
      expect(h.at.z, `${h.id} ahead of the stools`).toBeLessThan(front);
      expect(h.at.z, `${h.id} in front of the front wall`).toBeGreaterThan(BOARD.z);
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

  test("leads_stand_two_deep_at_the_front_left_then_in_a_second_column_just_right_of_the_first_then_again_a_half_step_back", async () => {
    // Catches a lead column three deep, which stands on the bench's stools, or leads at the front right, where the bookshelf is.
    const { BOARD_SIZE } = await load();
    const leads = of(await seated(house(Array.from({ length: 6 }, (_, i) => lead(`a${i}`)))), "lead");
    for (const l of leads) expect(l.at.x, l.id).toBeLessThan(-BOARD_SIZE.width / 2);
    const [a0, a1, a2, a3, a4, a5] = leads.map((l) => l.at);
    expect([a1.x, a1.z > a0.z]).toEqual([a0.x, true]);
    expect(a2.x - a0.x).toBeGreaterThan(0.5);
    expect(a2.x - a0.x).toBeLessThan(1);
    expect([a3.x, a3.z > a2.z]).toEqual([a2.x, true]);
    expect([a4.x, a4.z > a0.z, a4.z < a1.z]).toEqual([a0.x, true, true]);
    expect(a5.x).toBe(a1.x);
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

  test("no_two_things_share_a_place_even_in_a_crowded_room", async () => {
    const all = await seated({ ...withLeads(crowd(9)), parcels: [1, 2, 3, 4, 5, 6, 7, 8].map(parcel) });
    expect(all.length).toBe(1 + 4 + 45 + 8);
    const standing = all.filter((p): p is Exclude<InPlaced, { kind: "parcel" }> => p.kind !== "parcel");
    for (const [i, a] of standing.entries()) {
      for (const b of standing.slice(i + 1)) expect(dist(a.at, b.at), `${keyOf(a)} and ${keyOf(b)} stand apart`).toBeGreaterThan(0.3);
    }
  });

  test("the_same_house_and_seats_give_the_same_places_on_every_call", async () => {
    const { interior, seatsAfter } = await load();
    const h = house([lead("a1", {}, [char("x1", { role: "Plan" }), char("x2")]), lead("a2")], { parcels: [parcel(2), parcel(1)] });
    const seats = seatsAfter({}, h, 0);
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
    const seats = seatsAfter({}, house([lead("a1", {}, [char("b0"), char("p0", { role: "Plan" })]), lead("a2", {}, [char("b1"), char("gone", { stage: "done" })])]), T);
    expect(seats).toEqual({
      b0: { station: "bench", index: 0, since: T }, p0: { station: "planning", index: 0, since: T }, b1: { station: "bench", index: 1, since: T },
    });
  });

  test("a_leaver_is_dropped_at_once_nobody_shifts_up_and_the_next_comer_fills_the_gap", async () => {
    // Catches a crowd that shuffles along when a neighbour leaves, or a newcomer that stands while a stool is free.
    const { seatsAfter } = await load();
    const [b0, b1, b2] = at("general-purpose", 3);
    const first = seatsAfter({}, room(b0, b1, b2), T);
    const after = seatsAfter(first, room(b0, b2), T + 1);
    expect(after).toEqual({ [b0.id]: first[b0.id], [b2.id]: first[b2.id] });
    const comer = char("new", { role: "claude" });
    expect(seatsAfter(after, room(b0, b2, comer), T + 2).new).toEqual({ station: "bench", index: 1, since: T + 2 });
  });

  test("the_next_comer_at_a_full_station_stands_behind_its_stools", async () => {
    const { seatsAfter, STOOLS } = await load();
    const crowd = at("Explore", STOOLS + 2);
    const seats = seatsAfter({}, room(...crowd), T);
    expect(crowd.map((c) => seats[c.id].index)).toEqual(Array.from({ length: STOOLS + 2 }, (_, i) => i));
    expect(seatsAfter(seats, room(...crowd, char("late", { role: "explorer" })), T + 5).late.index).toBe(STOOLS + 2);
  });

  test("a_worker_whose_station_changes_stays_for_its_20_s_then_moves_to_the_lowest_free_index_there", async () => {
    // Catches a worker that jumps at once on every edit, or one that never moves.
    const { seatsAfter, MIN_STAY_MS } = await load();
    expect(MIN_STAY_MS).toBe(20_000);
    const tester = char("t0", { role: "test-writer" });
    const coder = char("i0", { role: "implementer", edit: "code" });
    const first = seatsAfter({}, room(tester, coder), T);
    const testing = { ...coder, edit: "test" as const };
    const early = seatsAfter(first, room(tester, testing), T + MIN_STAY_MS - 1);
    expect(early.i0).toEqual({ station: "bench", index: 0, since: T });
    const moved = seatsAfter(early, room(tester, testing), T + MIN_STAY_MS);
    expect(moved.i0).toEqual({ station: "test-bench", index: 1, since: T + MIN_STAY_MS });
    expect(moved.t0).toEqual(first.t0);
  });

  test("only_the_newest_wanted_station_counts_while_a_worker_waits", async () => {
    // Catches a worker that walks to a station it has already left behind.
    const { seatsAfter, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    let seats = seatsAfter({}, room(coder), T);
    seats = seatsAfter(seats, room({ ...coder, edit: "test" }), T + 5000);
    seats = seatsAfter(seats, room(coder), T + 10_000);
    expect(seatsAfter(seats, room(coder), T + MIN_STAY_MS + 1).i0).toEqual({ station: "bench", index: 0, since: T });
  });

  test("an_asking_or_stuck_worker_never_moves_and_moves_at_once_when_it_works_again_after_its_20_s", async () => {
    // Catches an asker or a stuck worker that is somewhere else when the user comes to help.
    const { seatsAfter, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    const first = seatsAfter({}, room(coder), T);
    for (const over of [{ stage: "needs_you" as const, needs: "permission", since: T }, { stage: "needs_you" as const, needs: "stuck", reason: "rate limit", since: T }]) {
      const waiting = seatsAfter(first, room({ ...coder, edit: "test", ...over }), T + 60_000);
      expect(waiting.i0, over.needs).toEqual(first.i0);
      expect(seatsAfter(waiting, room({ ...coder, edit: "test" }), T + 61_000).i0).toEqual({ station: "test-bench", index: 0, since: T + 61_000 });
    }
    expect(seatsAfter(first, room({ ...coder, edit: "test" }), T + MIN_STAY_MS - 1).i0).toEqual(first.i0);
  });
});

describe("nextMoveAt", () => {
  const T = 1_000_000;
  test("is_when_the_first_waiting_move_comes_due_and_infinity_with_none", async () => {
    // Catches a room that never draws again when a move comes due, so the worker stays put until the next state frame.
    const { seatsAfter, nextMoveAt, MIN_STAY_MS } = await load();
    const coder = char("i0", { role: "implementer", edit: "code" });
    const other = char("i1", { role: "implementer", edit: "code" });
    const later = seatsAfter(seatsAfter({}, house([lead("a1", {}, [coder])]), T), house([lead("a1", {}, [coder, other])]), T + 3000);
    const calm = house([lead("a1", {}, [coder, other])]);
    expect(nextMoveAt(later, calm, T + 4000)).toBe(Infinity);
    const both = house([lead("a1", {}, [{ ...coder, edit: "test" }, { ...other, edit: "test" }])]);
    expect(nextMoveAt(later, both, T + 4000)).toBe(T + MIN_STAY_MS);
    const asking = house([lead("a1", {}, [{ ...coder, edit: "test", stage: "needs_you", needs: "permission", since: T }])]);
    expect(nextMoveAt(later, asking, T + 4000), "an asker waits for its answer, not the clock").toBe(Infinity);
  });
});

describe("drawn", () => {
  const leadAt = (id: string, x: number): InPlaced => ({ kind: "lead", id, colour: "#abc", pose: "work", at: { x, z: -3 } });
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
