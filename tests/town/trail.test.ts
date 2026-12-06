import { describe, expect, test } from "vitest";
import type { House, Parcel } from "../../server/types.ts";

const load = () => import("../../web/src/town/trail.ts");

const NOW = Date.UTC(2026, 11, 5, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const EIGHT = ["Goal", "Map", "Grill", "Spec", "Tickets", "Build", "Review", "PR"];
type Phase = NonNullable<House["phase"]>;
const house = (over: Partial<House> = {}): House => ({ project: "alpha", cwd: "/work/alpha", leads: [], ...over });
/** A house whose phase file says `phase`, written 3 minutes before NOW unless `phase.at` says otherwise. */
const filed = (phase: Partial<Phase>, over: Partial<House> = {}) => house({ phase: { phase: "Build", steps: EIGHT, at: NOW - 3 * MIN, ...phase }, ...over });
const pr = (number: number, over: Partial<Parcel> = {}): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/${number}`, draft: false, checks: "green", ...over });
type P = { x: number; y: number };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
/** The index of the route's point nearest `p`. */
const nearest = (route: P[], p: P) => route.reduce((best, q, i) => (dist(q, p) < dist(route[best], p) ? i : best), 0);

describe("the trail's stops", () => {
  test("stops_before_the_phase_are_done_the_phase_is_now_and_the_rest_later_in_order_along_the_road", async () => {
    const { boardOf } = await load();
    const board = boardOf(filed({ phase: "Build" }), false, NOW);
    expect(board.state).toBe("fresh");
    expect(board.stops.map((s) => s.state)).toEqual(["done", "done", "done", "done", "done", "now", "later", "later"]);
    expect(board.stops.map((s) => s.label)).toEqual(EIGHT);
    const along = board.stops.map((s) => nearest(board.route, s));
    expect(along, "each stop lies further along the road than the one before").toEqual([...along].sort((a, b) => a - b));
    expect(new Set(along).size).toBe(8);
    for (const s of board.stops) expect(dist(s, board.route[nearest(board.route, s)]), "a stop sits on the road").toBeLessThan(15);
  });

  test("a_step_back_shows_by_position_only", async () => {
    const { boardOf } = await load();
    const back = boardOf(filed({ phase: "Build" }), false, NOW);
    const review = boardOf(filed({ phase: "Review" }), false, NOW);
    expect(review.stops.map((s) => s.state)).toEqual(["done", "done", "done", "done", "done", "done", "now", "later"]);
    expect(back.stops[6].state, "Review is later again after the step back to Build").toBe("later");
  });

  test("a_phase_not_among_the_steps_marks_no_stop_and_inks_no_road", async () => {
    const { boardOf } = await load();
    const board = boardOf(filed({ phase: "Polish" }), false, NOW);
    expect(board.stops.map((s) => s.state)).toEqual(Array(8).fill("later"));
    expect(board.inked).toBe(0);
  });

  test("a_phase_with_no_steps_gets_one_stop_and_it_is_the_phase", async () => {
    const { boardOf } = await load();
    const board = boardOf(filed({ phase: "Build", steps: undefined }), false, NOW);
    expect(board.stops).toHaveLength(1);
    expect(board.stops[0]).toMatchObject({ label: "Build", state: "now" });
  });

  test("the_road_is_inked_from_the_start_flag_to_the_current_stop_and_no_further", async () => {
    const { boardOf, partOf } = await load();
    for (const phase of ["Goal", "Build", "PR"]) {
      const board = boardOf(filed({ phase }), false, NOW);
      const inked = partOf(board.route, 0, board.inked);
      const now = board.stops.find((s) => s.state === "now")!;
      expect(dist(inked.at(-1)!, now), phase).toBeLessThan(2);
      expect(dist(inked[0], board.flag), phase).toBeLessThan(2);
    }
  });

  test("up_to_10_steps_run_in_one_row_to_the_right_and_11_to_24_go_out_along_the_top_and_back_along_the_bottom", async () => {
    const { boardOf, FACE } = await load();
    const steps = (n: number) => Array.from({ length: n }, (_, i) => `Step ${i + 1}`);
    const ten = boardOf(filed({ phase: "Step 1", steps: steps(10) }), false, NOW);
    expect(ten.end!.x, "the X is on the right").toBeGreaterThan(FACE.width * 0.75);
    expect(ten.flag.x, "the flag is on the left").toBeLessThan(FACE.width * 0.25);

    for (const n of [11, 24]) {
      const board = boardOf(filed({ phase: "Step 1", steps: steps(n) }), false, NOW);
      expect(board.stops).toHaveLength(n);
      const [first, last] = [board.stops.slice(0, 3), board.stops.slice(-3)];
      for (const s of first) expect(s.y, `${n}: the first stops are along the top`).toBeLessThan(FACE.height / 2);
      for (const s of last) expect(s.y, `${n}: the last stops are along the bottom`).toBeGreaterThan(FACE.height / 2);
      expect(board.end!.x, `${n}: the road comes back to the left`).toBeLessThan(FACE.width * 0.25);
      const gaps = board.stops.slice(1).map((s, i) => dist(s, board.stops[i]));
      expect(Math.min(...gaps), `${n}: stops stay apart`).toBeGreaterThan(80);
      for (const s of board.stops) {
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(FACE.width);
      }
    }
  });
});

describe("the ticket stones and the gate", () => {
  const states = (b: { stones: { state: string }[] }) => b.stones.map((s) => s.state);

  test("one_stone_per_ticket_done_then_blocked_then_open_beside_the_current_leg_never_on_the_road_and_spaced", async () => {
    const { boardOf, ROAD, partOf } = await load();
    for (const steps of [EIGHT, Array.from({ length: 24 }, (_, i) => (i === 13 ? "Build" : `Step ${i + 1}`))]) {
      const board = boardOf(filed({ phase: "Build", steps, tickets: { done: 7, blocked: 1, open: 4 } }), false, NOW);
      expect(states(board)).toEqual([...Array(7).fill("done"), "blocked", ...Array(4).fill("open")]);
      const at = board.stops.findIndex((s) => s.state === "now");
      const [from, to] = [nearest(board.route, board.stops[at]), nearest(board.route, board.stops[at + 1])];
      for (const s of board.stones) {
        const on = nearest(board.route, s);
        expect(on, "on the current leg").toBeGreaterThan(from);
        expect(on, "on the current leg").toBeLessThan(to);
        expect(dist(s, board.route[on]), "beside the road, not on it").toBeGreaterThan(ROAD / 2 + s.r);
      }
      for (const [i, a] of board.stones.entries()) {
        for (const b of board.stones.slice(i + 1)) expect(dist(a, b), `${steps.length} steps: stones apart`).toBeGreaterThan(2.2 * a.r);
      }
      const inked = partOf(board.route, 0, board.inked).at(-1)!;
      expect(dist(inked, board.stops[at]), "the road under the stones stays grey").toBeLessThan(2);
    }
  });

  test("with_no_current_stop_the_stones_go_on_the_first_leg", async () => {
    const { boardOf } = await load();
    const board = boardOf(filed({ phase: "Polish", tickets: { open: 3 } }), false, NOW);
    expect(states(board)).toEqual(["open", "open", "open"]);
    const second = nearest(board.route, board.stops[1]);
    for (const s of board.stones) expect(nearest(board.route, s)).toBeLessThan(second);
  });

  test("more_than_18_stones_are_smaller_and_more_than_30_tickets_draw_30_keeping_the_done_share", async () => {
    const { boardOf } = await load();
    const r = (done: number) => boardOf(filed({ tickets: { done } }), false, NOW).stones[0].r;
    expect(r(19)).toBeLessThan(r(18));
    const many = boardOf(filed({ tickets: { done: 20, blocked: 1, open: 39 } }), false, NOW);
    expect(many.stones).toHaveLength(30);
    expect(states(many).filter((s) => s === "done")).toHaveLength(10);
    expect(states(many).filter((s) => s === "blocked").length, "a blocked ticket keeps its stone").toBeGreaterThan(0);
    const lopsided = boardOf(filed({ tickets: { done: 999, blocked: 1 } }), false, NOW);
    expect(states(lopsided)).toEqual([...Array(29).fill("done"), "blocked"]);
  });

  test("on_any_leg_of_any_plan_the_stones_stay_clear_of_the_whole_road_of_each_other_and_of_the_face_edges", async () => {
    // Catches stones crowding on the inside of a bend, or landing on another part of a winding road.
    const { boardOf, ROAD, FACE } = await load();
    for (const n of [1, 8, 10, 11, 24]) {
      const steps = Array.from({ length: n }, (_, i) => `Step ${i + 1}`);
      for (const phase of steps) {
        for (const done of [5, 12, 30]) {
          const board = boardOf(filed({ phase, steps, tickets: { done } }), false, NOW);
          const what = `${n} steps at ${phase}, ${done} stones`;
          for (const [i, s] of board.stones.entries()) {
            expect(dist(s, board.route[nearest(board.route, s)]), `${what}: off the road`).toBeGreaterThan(ROAD / 2 + s.r);
            for (const b of board.stones.slice(i + 1)) expect(dist(s, b), `${what}: apart`).toBeGreaterThan(2.2 * s.r);
            expect(Math.min(s.x, s.y, FACE.width - s.x, FACE.height - s.y), `${what}: on the face`).toBeGreaterThan(s.r * 1.25);
          }
        }
      }
    }
  });

  test("no_ticket_counts_draw_no_stones_and_no_gate", async () => {
    const { boardOf } = await load();
    expect(boardOf(filed({}), false, NOW)).toMatchObject({ stones: [], gate: null });
    expect(boardOf(house(), false, NOW)).toMatchObject({ stones: [], gate: null });
  });

  test("the_gate_crosses_the_road_at_the_first_blocked_stone_while_a_ticket_is_blocked", async () => {
    const { boardOf } = await load();
    const board = boardOf(filed({ tickets: { done: 2, blocked: 2, open: 2 } }), false, NOW);
    const gate = board.gate!;
    expect(dist(gate, board.route[nearest(board.route, gate)]), "on the road, between two of its points").toBeLessThan(10);
    const closest = board.stones.reduce((best, s, i) => (dist(s, gate) < dist(board.stones[best], gate) ? i : best), 0);
    expect(closest, "by the first blocked stone").toBe(2);
    expect(boardOf(filed({ tickets: { done: 2, open: 2, blocked: 0 } }), false, NOW).gate).toBeNull();
  });
});

describe("the cap and the crown", () => {
  const OLD = NOW - 3 * DAY - 1;

  test("a_file_written_3_days_ago_is_fresh_and_a_millisecond_more_is_old", async () => {
    const { boardOf } = await load();
    expect(boardOf(filed({ at: NOW - 3 * DAY }), false, NOW).state).toBe("fresh");
    expect(boardOf(filed({ at: OLD }), false, NOW).state).toBe("old");
    expect(boardOf(house(), false, NOW).state).toBe("none");
  });

  test("the_cap_is_on_the_current_stop_upright_on_the_ledge_with_no_file_or_no_current_stop_and_fallen_on_an_old_file", async () => {
    const { boardOf } = await load();
    const fresh = boardOf(filed({ phase: "Build" }), false, NOW);
    expect(fresh.cap).toEqual({ on: "stop", x: fresh.stops[5].x, y: fresh.stops[5].y });
    expect(boardOf(house(), false, NOW).cap).toMatchObject({ on: "ledge", fallen: false });
    expect(boardOf(filed({ phase: "Polish" }), false, NOW).cap).toMatchObject({ on: "ledge", fallen: false });
    expect(boardOf(filed({ phase: "Build", at: OLD }), false, NOW).cap).toMatchObject({ on: "ledge", fallen: true });
    expect(boardOf(filed({ phase: "Polish", at: OLD }), false, NOW).cap).toMatchObject({ on: "ledge", fallen: true });
  });

  test("a_card_puts_the_crown_on_the_current_stop_or_the_start_flag_even_over_a_blocked_ticket", async () => {
    const { boardOf } = await load();
    const blocked = { tickets: { done: 1, blocked: 1 } };
    const fresh = boardOf(filed({ phase: "Build", ...blocked }), true, NOW);
    expect(fresh.crown).toEqual({ on: "stop", x: fresh.stops[5].x, y: fresh.stops[5].y });
    const off = boardOf(filed({ phase: "Polish", ...blocked }), true, NOW);
    expect(off.crown).toEqual({ on: "flag", ...off.flag });
    const none = boardOf(house(), true, NOW);
    expect(none.crown).toEqual({ on: "flag", ...none.flag });
    expect(boardOf(filed({ phase: "Build", at: OLD }), true, NOW).crown).toMatchObject({ on: "stop" });
  });

  test("with_no_card_a_blocked_ticket_on_a_fresh_file_puts_the_crown_on_the_gate_and_otherwise_there_is_none", async () => {
    const { boardOf } = await load();
    const blocked = { tickets: { done: 1, blocked: 1 } };
    const fresh = boardOf(filed(blocked), false, NOW);
    expect(fresh.crown).toEqual({ on: "gate", x: fresh.gate!.x, y: fresh.gate!.y });
    const old = boardOf(filed({ ...blocked, at: OLD }), false, NOW);
    expect(old.gate, "an old file keeps its gate, faded").not.toBeNull();
    expect(old.crown).toBeNull();
    expect(boardOf(filed({ tickets: { done: 1, open: 1 } }), false, NOW).crown).toBeNull();
    expect(boardOf(house(), false, NOW).crown).toBeNull();
  });
});

describe("the coins and the chest", () => {
  const prs = [pr(3, { checks: "red" }), pr(9, { checks: "running", review: { state: "ready" } }), pr(4, { checks: "none" }), pr(8), pr(5), pr(7), pr(6)];

  test("the_six_newest_prs_are_coins_on_the_last_leg_rimmed_in_their_check_colour_with_the_seal_when_her_review_is_ready", async () => {
    const { boardOf } = await load();
    const { CHECKS } = await import("../../web/src/town/colours.ts");
    const board = boardOf(filed({}, { parcels: prs }), false, NOW);
    expect(board.coins.map((c) => c.number)).toEqual([9, 8, 7, 6, 5, 4]);
    expect(board.coins.map((c) => c.rim)).toEqual([CHECKS.running, CHECKS.green, CHECKS.green, CHECKS.green, CHECKS.green, CHECKS.none]);
    expect(board.coins.map((c) => c.seal)).toEqual([true, false, false, false, false, false]);
    expect(CHECKS.red).not.toBe(CHECKS.green);
    const last = nearest(board.route, board.stops.at(-1)!);
    for (const [i, c] of board.coins.entries()) {
      if (c.on !== "face") throw new Error(`coin ${c.number} is not on the face`);
      expect(nearest(board.route, c), "after the last stop").toBeGreaterThan(last);
      expect(dist(c, board.route[nearest(board.route, c)]), "on the road").toBeLessThan(10);
      expect(dist(c, board.end!), "short of the X").toBeGreaterThan(90);
      for (const d of board.coins.slice(i + 1)) if (d.on === "face") expect(dist(c, d), "apart").toBeGreaterThan(100);
    }
  });

  test("stones_on_the_last_leg_stay_clear_of_its_coins", async () => {
    const { boardOf } = await load();
    for (const n of [8, 24]) {
      const steps = Array.from({ length: n }, (_, i) => `Step ${i + 1}`);
      const board = boardOf(filed({ phase: steps.at(-1), steps, tickets: { done: 20, open: 10 } }, { parcels: prs }), false, NOW);
      for (const c of board.coins) for (const s of board.stones) if (c.on === "face") expect(dist(c, s), `${n} steps`).toBeGreaterThan(55 + s.r * 1.25);
    }
  });

  test("with_no_phase_file_the_coins_lean_on_the_ledge_left_of_the_chest", async () => {
    const { boardOf } = await load();
    const board = boardOf(house({ parcels: prs.slice(0, 3), merged: 9 }), false, NOW);
    const xs = board.coins.map((c) => (c.on === "ledge" ? c.x : NaN));
    for (const x of xs) expect(x).toBeLessThan(board.chest.x - 100);
    expect(Math.min(...xs.slice(1).map((x, i) => Math.abs(x - xs[i])))).toBeGreaterThan(100);
  });

  test("the_chest_heaps_one_coin_per_merged_pr_up_to_40_and_none_before_they_are_read", async () => {
    const { boardOf } = await load();
    expect(boardOf(filed({}, { merged: 7 }), false, NOW).chest.coins).toBe(7);
    expect(boardOf(filed({}, { merged: 140 }), false, NOW).chest.coins).toBe(40);
    expect(boardOf(filed({}), false, NOW).chest.coins).toBe(0);
    const one = boardOf(filed({ steps: EIGHT }), false, NOW);
    expect(Math.abs(one.chest.x - one.end!.x), "under the X").toBeLessThan(60);
  });
});

describe("the press's words", () => {
  const NO_FILE = "No phase file. Funtown shows what one says; any agent or workflow can write .claude/phase.json.";
  const desk = filed(
    { phase: "Build", spec: "the desk", summary: "Building the Desk: 7 of 12 in.", note: "a note", tickets: { done: 7, open: 4, blocked: 1 }, parked: { newest: "Ask the Queen" } },
    { parcels: [pr(51, { title: "The Desk", checks: "running", draft: true }), pr(50, { title: "Keys", checks: "red" })], merged: 23 },
  );

  test("a_fresh_file_gives_where_the_project_is_the_ticket_counts_and_the_prs_merged_and_parked_idea", async () => {
    const { boardOf } = await load();
    expect(boardOf(desk, false, NOW).words).toEqual({
      left: ["alpha", "Build, step 6 of 8", "Spec: the desk", "Building the Desk: 7 of 12 in.", "Written 3 min ago"],
      middle: ["Tickets", "7 done", "4 open", "1 blocked"],
      right: ["PRs", "#51 The Desk, checks running, draft", "#50 Keys, checks failed", "23 merged", "Newest parked idea", "Ask the Queen"],
      band: null,
    });
  });

  test("the_phase_stands_alone_when_it_is_not_among_the_steps_the_note_stands_in_for_a_missing_summary_and_missing_counts_say_so", async () => {
    const { boardOf } = await load();
    const words = boardOf(filed({ phase: "Polish", note: "tidy up", at: NOW - 5000 }, { merged: 0 }), false, NOW).words;
    expect(words.left).toEqual(["alpha", "Polish", "tidy up", "Written just now"]);
    expect(words.middle).toEqual(["No ticket counts in the phase file."]);
    expect(words.right).toEqual(["PRs", "0 merged"]);
    expect(boardOf(filed({ phase: "Build", steps: undefined }), false, NOW).words.left[1]).toBe("Build");
    expect(boardOf(filed({ tickets: { done: 2 } }), false, NOW).words.middle).toEqual(["Tickets", "2 done", "0 open", "0 blocked"]);
  });

  test("more_than_six_prs_end_in_and_n_more_and_merged_prs_not_yet_read_say_so", async () => {
    const { boardOf } = await load();
    const right = boardOf(filed({}, { parcels: Array.from({ length: 8 }, (_, i) => pr(i + 1)) }), false, NOW).words.right;
    expect(right).toEqual(["PRs", ...[8, 7, 6, 5, 4, 3].map((n) => `#${n} PR ${n}, checks passed`), "and 2 more", "merged: not read yet"]);
  });

  test("an_old_file_carries_the_band_with_the_day_it_was_written_and_how_many_days_ago", async () => {
    const { boardOf } = await load();
    const { band } = boardOf(filed({ at: NOW - 7 * DAY }), false, NOW).words;
    expect(band).toMatch(/^Not written since .*28.* \(7 days\)\. It may no longer be true\.$/);
    expect(band).toMatch(/nov/i);
    expect(boardOf(filed({ at: NOW - 3 * DAY }), false, NOW).words.band).toBeNull();
  });

  test("no_phase_file_gives_the_project_and_the_no_file_line_and_still_the_prs", async () => {
    const { boardOf } = await load();
    expect(boardOf(house({ parcels: [pr(14, { title: "Timer" })], merged: 9 }), false, NOW).words).toEqual({
      left: ["alpha", NO_FILE],
      middle: [],
      right: ["PRs", "#14 Timer, checks passed", "9 merged"],
      band: null,
    });
  });

  test("the_files_own_text_and_pr_titles_are_cut_at_200_characters", async () => {
    const { boardOf } = await load();
    const long = "x".repeat(300);
    const words = boardOf(filed({ phase: long, summary: long, spec: long, parked: { newest: long } }, { parcels: [pr(1, { title: long })] }), false, NOW).words;
    const longest = (line: string) => Math.max(0, ...(line.match(/x+/g) ?? []).map((run) => run.length));
    const cut = [...words.left, ...words.right].filter((line) => line.includes("xxx"));
    expect(cut, "the phase, spec, summary, parked idea and title").toHaveLength(5);
    for (const line of cut) expect(longest(line), line.slice(0, 20)).toBe(199);
    expect(words.left).toContain(`${"x".repeat(199)}…`);
  });
});
