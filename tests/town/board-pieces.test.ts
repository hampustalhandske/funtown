import { describe, expect, test } from "vitest";
import { Vector3 } from "three";
import type { House, Parcel } from "../../server/types.ts";
import type { Part } from "../../web/src/town/parts.tsx";
import { BOARD, BOARD_HEIGHT, BOARD_SIZE, FACE_Z, LEDGE_TOP } from "../../web/src/town/interior.ts";
import { FACE, boardOf } from "../../web/src/town/trail.ts";
import { QUEEN_TEAL, CHECKS } from "../../web/src/town/colours.ts";

const load = () => import("../../web/src/town/board-pieces.ts");

const NOW = Date.UTC(2026, 11, 5, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const STEPS = ["Goal", "Map", "Build", "Review", "PR"];
const pr = (number: number, over: Partial<Parcel> = {}): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/${number}`, draft: false, checks: "green", ...over });
const house = (over: Partial<House> = {}): House => ({ project: "alpha", cwd: "/work/alpha", leads: [], ...over });
/** A house with a phase file written 3 minutes ago, unless `at` says otherwise. */
const filed = (over: Partial<House> = {}, phase: Partial<NonNullable<House["phase"]>> = {}) =>
  house({ phase: { phase: "Build", steps: STEPS, at: NOW - 3 * MIN, ...phase }, ...over });
const where = (p: Part) => new Vector3().setFromMatrixPosition(p.matrix);
const near = (a: Vector3, b: [number, number, number], tolerance = 0.3) => Math.hypot(a.x - b[0], a.y - b[1]) < tolerance;
/** Whether the crown's first part hovers `lift` above `place`, which is where the model puts the crown (it hovers over the cap, never hides it). */
const above = (crown: Part[], place: [number, number, number], lift: number) => near(where(crown[0]), [place[0], place[1] + lift, place[2]], 0.01);

describe("faceToWorld", () => {
  test("the_face_corners_and_middle_land_on_the_boards_corners_and_middle_just_in_front_of_it", async () => {
    // Catches a face coordinate mapped with y the wrong way up, or to the wrong size.
    const { faceToWorld } = await load();
    expect(faceToWorld({ x: FACE.width / 2, y: FACE.height / 2 })).toEqual([BOARD.x, BOARD_HEIGHT, BOARD.z + FACE_Z]);
    const [left, top] = faceToWorld({ x: 0, y: 0 });
    expect(left).toBeCloseTo(BOARD.x - BOARD_SIZE.width / 2);
    expect(top).toBeCloseTo(BOARD_HEIGHT + BOARD_SIZE.height / 2);
    const [right, bottom] = faceToWorld({ x: FACE.width, y: FACE.height });
    expect(right).toBeCloseTo(BOARD.x + BOARD_SIZE.width / 2);
    expect(bottom).toBeCloseTo(BOARD_HEIGHT - BOARD_SIZE.height / 2);
  });
});

describe("the crown", () => {
  test("a_house_with_a_card_puts_the_crown_on_the_current_stop_as_the_model_says", async () => {
    // Catches a crown drawn somewhere other than the model's place for it.
    const { piecesOf, faceToWorld, CROWN_LIFT } = await load();
    const board = boardOf(filed(), true, NOW);
    expect(board.crown).toMatchObject({ on: "stop" });
    const crown = piecesOf(board).crown;
    expect(crown.length).toBeGreaterThan(0);
    expect(above(crown, faceToWorld(board.crown!), CROWN_LIFT)).toBe(true);
  });

  test("the_crown_is_on_the_gate_for_a_blocked_ticket_and_absent_when_nothing_waits_or_the_file_is_old", async () => {
    const { piecesOf, faceToWorld, CROWN_LIFT } = await load();
    const blocked = boardOf(filed({}, { tickets: { open: 2, blocked: 1, done: 1 } }), false, NOW);
    expect(blocked.crown).toMatchObject({ on: "gate" });
    expect(above(piecesOf(blocked).crown, faceToWorld(blocked.gate!), CROWN_LIFT)).toBe(true);
    expect(piecesOf(boardOf(filed(), false, NOW)).crown).toEqual([]);
    const old = boardOf(filed({}, { at: NOW - 4 * DAY, tickets: { blocked: 1 } }), false, NOW);
    expect(old.crown, "an old file's gate carries no crown").toBeNull();
    expect(piecesOf(old).crown).toEqual([]);
  });

  test("with_no_phase_file_a_card_puts_the_crown_on_the_start_flag", async () => {
    const { piecesOf, faceToWorld, CROWN_LIFT } = await load();
    const board = boardOf(house(), true, NOW);
    expect(board.crown).toMatchObject({ on: "flag" });
    expect(above(piecesOf(board).crown, faceToWorld(board.flag), CROWN_LIFT)).toBe(true);
  });
});

describe("the cap", () => {
  test("on_a_fresh_file_the_cap_sits_on_the_current_stop_and_stands_upright_on_the_ledge_with_no_file", async () => {
    const { piecesOf, faceToWorld } = await load();
    const fresh = boardOf(filed(), false, NOW);
    const onStop = piecesOf(fresh).cap;
    expect(near(where(onStop[0]), faceToWorld(fresh.stops.find((s) => s.state === "now")!), 0.1)).toBe(true);
    const none = boardOf(house(), false, NOW);
    const parked = piecesOf(none).cap;
    for (const part of parked) expect(where(part).y, "on the ledge").toBeLessThan(LEDGE_TOP + 0.5);
    expect(Math.min(...parked.map((p) => where(p).y))).toBeGreaterThan(LEDGE_TOP);
  });

  test("on_an_old_file_the_cap_lies_fallen_on_the_ledge_not_upright", async () => {
    // Catches a fallen cap drawn as the upright one.
    const { piecesOf } = await load();
    const upright = piecesOf(boardOf(house(), false, NOW)).cap;
    const fallen = piecesOf(boardOf(filed({}, { at: NOW - 4 * DAY }), false, NOW)).cap;
    const top = (parts: Part[]) => Math.max(...parts.map((p) => where(p).y));
    expect(top(fallen)).toBeLessThan(top(upright));
    for (const part of fallen) expect(where(part).y).toBeGreaterThan(LEDGE_TOP);
  });
});

describe("the coins", () => {
  test("each_open_pr_is_a_coin_on_the_last_leg_rimmed_in_its_check_colour_and_a_ready_review_adds_the_queens_seal", async () => {
    const { piecesOf, faceToWorld } = await load();
    const parcels = [pr(1), pr(2, { checks: "red" }), pr(3, { checks: "running", review: { state: "ready", steward: "st1", letter: "L1" } })];
    const board = boardOf(filed({ parcels }), false, NOW);
    const { coins } = piecesOf(board);
    expect(board.coins).toHaveLength(3);
    for (const c of board.coins) {
      if (c.on !== "face") throw new Error("a coin on the face");
      const mine = coins.filter((p) => near(where(p), faceToWorld(c), 0.2));
      expect(mine.map((p) => p.colour), `#${c.number}'s rim`).toContain(c.rim);
      expect(mine.some((p) => p.colour === QUEEN_TEAL), `#${c.number}'s seal`).toBe(c.seal);
    }
    expect(board.coins.map((c) => c.rim)).toEqual([CHECKS.running, CHECKS.red, CHECKS.green]);
  });

  test("with_no_phase_file_the_coins_lean_on_the_ledge_and_an_old_file_keeps_them_bright", async () => {
    const { piecesOf } = await load();
    const none = boardOf(house({ parcels: [pr(1), pr(2)] }), false, NOW);
    for (const part of piecesOf(none).coins) expect(where(part).y).toBeGreaterThan(LEDGE_TOP);
    for (const part of piecesOf(none).coins) expect(where(part).y).toBeLessThan(LEDGE_TOP + 0.7);
    const old = boardOf(filed({ parcels: [pr(1, { checks: "red" })] }, { at: NOW - 5 * DAY }), false, NOW);
    expect(old.state).toBe("old");
    expect(piecesOf(old).coins.map((p) => p.colour)).toContain(CHECKS.red);
  });

  test("a_coins_place_is_one_function_both_the_drawing_and_the_pick_use", async () => {
    // Catches a pick target that sits where the coin is not drawn.
    const { piecesOf, coinAt } = await load();
    const board = boardOf(filed({ parcels: [pr(1), pr(2)] }), false, NOW);
    const { coins } = piecesOf(board);
    for (const c of board.coins) expect(coins.some((p) => near(where(p), coinAt(c), 0.2)), `#${c.number}`).toBe(true);
  });
});

describe("the chest", () => {
  test("it_heaps_the_merged_count_at_most_40_and_stays_empty_while_the_count_is_absent", async () => {
    const { piecesOf } = await load();
    const heap = (merged?: number) => piecesOf(boardOf(filed({ merged }), false, NOW)).heap.length;
    expect(heap(undefined)).toBe(0);
    expect(heap(0)).toBe(0);
    expect(heap(23)).toBe(23);
    expect(heap(40)).toBe(40);
    expect(heap(140)).toBe(40);
  });

  test("the_chest_stands_on_the_ledge_under_the_x_with_its_heap_inside", async () => {
    const { piecesOf, faceToWorld } = await load();
    const board = boardOf(filed({ merged: 12 }), false, NOW);
    const { chest, heap } = piecesOf(board);
    const [x] = faceToWorld({ x: board.chest.x, y: 0 });
    for (const part of [...chest, ...heap]) {
      expect(Math.abs(where(part).x - x), "within the chest's width").toBeLessThan(0.5);
      expect(where(part).y).toBeGreaterThan(LEDGE_TOP);
    }
  });
});

describe("the pressed board's pieces", () => {
  const height = (parts: Part[]) => {
    const ys = parts.map((p) => where(p).y);
    return Math.max(...ys) - Math.min(...ys);
  };

  test("the_cap_the_crown_and_the_coins_on_the_face_move_with_the_shrunk_picture_and_shrink", async () => {
    // Catches pieces left where the unshrunk picture had them, floating off the stops they mark.
    const { piecesOf, faceToWorld, coinAt, CROWN_LIFT } = await load();
    const { pressAt, PIECE_SCALE } = await import("../../web/src/town/board-press.ts");
    const board = boardOf(filed({ parcels: [pr(1), pr(2)] }), true, NOW);
    const [rest, pressed] = [piecesOf(board), piecesOf(board, true)];
    const stop = board.stops.find((s) => s.state === "now")!;
    const [x, y] = faceToWorld(pressAt(stop));
    expect(near(where(pressed.cap[0]), [x, y, 0], 0.5), "the cap is on the shrunk stop").toBe(true);
    expect(near(where(pressed.cap[0]), faceToWorld(stop), 0.2), "and no longer on the old one").toBe(false);
    expect(above(pressed.crown, faceToWorld(pressAt(board.crown!)), CROWN_LIFT * PIECE_SCALE)).toBe(true);
    for (const c of board.coins) expect(coinAt(c, true)).toEqual(faceToWorld(pressAt(c as { x: number; y: number })));
    expect(height(pressed.cap)).toBeCloseTo(height(rest.cap) * PIECE_SCALE, 2);
  });

  test("the_chest_the_heap_and_a_parked_cap_stay_on_the_ledge_when_pressed", async () => {
    // Catches ledge pieces dragged along with the picture, off the ledge.
    const { piecesOf } = await load();
    const board = boardOf(filed({ merged: 12 }, { at: NOW - 5 * DAY }), false, NOW);
    expect(board.cap.on).toBe("ledge");
    const [rest, pressed] = [piecesOf(board), piecesOf(board, true)];
    for (const key of ["chest", "heap", "cap"] as const) expect(pressed[key].map((p) => p.matrix.elements), key).toEqual(rest[key].map((p) => p.matrix.elements));
  });
});
