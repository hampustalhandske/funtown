import { describe, expect, test } from "vitest";
import type { Lead } from "../../server/types.ts";
import { MIN_STAY_MS, leadSpot } from "../../web/src/town/interior.ts";
import { BOARD_EDGE, DRAW_MS } from "../../web/src/town/lead-draw.ts";
import { atBoard } from "../../web/src/town/interior.ts";
import { leadPlaceAt, leadsAfter, nextLeadChange, type LeadSeats } from "../../web/src/town/lead-places.ts";
import { WALK_SPEED } from "../../web/src/town/folk.ts";
import { leadRoute } from "../../web/src/town/room-walks.ts";
import { routeLength } from "../../web/src/town/walk.ts";
import type { Spot } from "../../web/src/town/layout.ts";
import { house, lead } from "./fixtures.ts";

// A lead's draw: when its own phase changes to another step it walks to the board's edge, draws there for DRAW_MS and walks
// back. These test `leadsAfter` and `nextLeadChange`, the room's one memory of where each lead stands.

const T = 1_000_000;
const alpha = (...leads: Lead[]) => house("alpha", leads);
/** Lead `a1` whose own phase is `name`, written at `at`, with `over` laid on top. */
const in_ = (name: string | null, over: Partial<Lead> = {}, at = 1): Lead => lead("a1", { ...(name === null ? {} : { phase: { phase: name, at } }), ...over });
const ASKING = { stage: "needs_you", needs: "question", since: 5 } as const;
const STUCK = { stage: "needs_you", needs: "stuck", reason: "rate limit", since: 5 } as const;
const RESTING = { stage: "needs_you", needs: "turn ended", since: 5 } as const;
const planning = { plan: true } as const;
/** How long a lead takes to walk between two of the room's spots, in ms, by the route and the walk speed. */
const walkMs = (a: Spot, b: Spot) => (routeLength(leadRoute(a, b)) / WALK_SPEED) * 1000;
const HOME = leadSpot(0);
const THERE = walkMs(HOME, BOARD_EDGE);
const BACK = walkMs(BOARD_EDGE, HOME);
const seated = (l: Lead, now = T) => leadsAfter(new Map(), alpha(l), now);
const seat = (seats: LeadSeats) => seats.get("a1")!;

describe("a lead's draw", () => {
  test("a_new_phase_walks_the_lead_to_the_boards_edge_for_the_draw_and_back_with_times_from_the_route", () => {
    const seats = leadsAfter(seated(in_("Plan")), alpha(in_("Build")), T + 1000);
    const start = T + 1000;
    expect(THERE).toBeGreaterThan(300);
    expect(seat(seats).at).toEqual(BOARD_EDGE);
    expect(atBoard(seat(seats).draw)).toBe(true);
    expect(seat(seats).draw).toMatchObject({ drawAt: start + THERE, leaves: start + THERE + DRAW_MS, backAt: start + THERE + DRAW_MS + BACK });
    expect(DRAW_MS).toBe(1500);
  });

  test("the_lead_stands_at_the_board_until_the_draw_is_done_then_goes_home_and_is_home_when_it_is_back", () => {
    const start = T + 1000;
    const after = (at: number) => leadsAfter(leadsAfter(seated(in_("Plan")), alpha(in_("Build")), start), alpha(in_("Build")), at);
    expect(seat(after(start + THERE + DRAW_MS - 1))).toMatchObject({ at: BOARD_EDGE });
    expect(atBoard(seat(after(start + THERE + DRAW_MS - 1)).draw)).toBe(true);
    const leaving = seat(after(start + THERE + DRAW_MS));
    expect(leaving).toMatchObject({ at: HOME });
    expect(atBoard(leaving.draw)).toBe(false);
    expect(leaving.draw).toBeDefined();
    const back = seat(after(start + THERE + DRAW_MS + BACK));
    expect(back).toMatchObject({ at: HOME, since: start + THERE + DRAW_MS + BACK });
    expect(back.draw).toBeUndefined();
  });

  test("a_lead_that_draws_faces_the_board_and_every_other_time_faces_its_place", () => {
    const seats = leadsAfter(seated(in_("Plan")), alpha(in_("Build")), T + 1);
    expect(seat(seats).facing).toBe(Math.PI);
    expect(seat(leadsAfter(seats, alpha(in_("Build")), T + 1 + THERE + DRAW_MS)).facing).toBe(0);
  });

  test("the_draw_starts_from_the_lead_s_own_place_at_the_table_too", () => {
    const table = leadPlaceAt("table", 0, 0).at;
    const seats = leadsAfter(seated(in_("Plan", planning)), alpha(in_("Build", planning)), T + 1);
    expect(seat(seats).draw!.drawAt).toBe(T + 1 + walkMs(table, BOARD_EDGE));
  });

  test("a_rewrite_of_the_same_phase_present_to_absent_and_first_sight_draw_nothing_but_absent_to_present_does", () => {
    // Catches a lead that walks to the board for every new summary or count, or for a phase file it only just met.
    expect(seat(leadsAfter(seated(in_("Plan")), alpha(in_("Plan", { phase: { phase: "Plan", at: 9, summary: "new" } })), T + 1)).draw).toBeUndefined();
    expect(seat(leadsAfter(seated(in_("Plan")), alpha(in_(null)), T + 1)).draw).toBeUndefined();
    expect(seat(seated(in_("Plan"))).draw).toBeUndefined();
    expect(atBoard(seat(seated(in_("Plan"))).draw)).toBe(false);
    expect(seat(leadsAfter(seated(in_(null)), alpha(in_("Plan")), T + 1)).draw).toBeDefined();
  });

  test("a_phase_that_goes_and_comes_back_is_drawn_again_as_absent_to_present", () => {
    const gone = leadsAfter(seated(in_("Plan")), alpha(in_(null)), T + 1);
    expect(seat(leadsAfter(gone, alpha(in_("Plan")), T + 2)).draw).toBeDefined();
  });

  test("a_change_during_a_draw_starts_one_more_after_it_and_only_the_newest_counts", () => {
    // Catches a lead that draws every step it was told about, or one that loses the last.
    const start = T + 1000;
    const done = start + THERE + DRAW_MS + BACK;
    let seats = leadsAfter(seated(in_("Plan")), alpha(in_("Build")), start);
    seats = leadsAfter(seats, alpha(in_("Test")), start + 500);
    seats = leadsAfter(seats, alpha(in_("Ship")), start + 700);
    expect(seat(seats).draw).toMatchObject({ drawAt: start + THERE });
    // The draw ends, and the one more starts from where the lead is, at once.
    seats = leadsAfter(seats, alpha(in_("Ship")), done);
    expect(seat(seats).draw).toMatchObject({ drawAt: done + THERE, backAt: done + THERE + DRAW_MS + BACK });
    expect(seat(seats).at).toEqual(BOARD_EDGE);
    // And that is the last: no third.
    seats = leadsAfter(seats, alpha(in_("Ship")), done + THERE + DRAW_MS + BACK);
    expect(seat(seats).draw).toBeUndefined();
    expect(seat(seats).since).toBe(done + THERE + DRAW_MS + BACK);
  });

  test("a_change_that_goes_back_to_the_phase_drawn_during_the_draw_still_counts_as_the_newest", () => {
    const start = T + 1000;
    let seats = leadsAfter(seated(in_("Plan")), alpha(in_("Build")), start);
    seats = leadsAfter(seats, alpha(in_("Plan")), start + 500);
    seats = leadsAfter(seats, alpha(in_("Plan")), start + THERE + DRAW_MS + BACK);
    expect(seat(seats).draw).toBeDefined();
  });

  test("an_asking_or_stuck_lead_never_starts_a_draw_and_starts_it_once_it_works_or_rests_again", () => {
    for (const quiet of [ASKING, STUCK]) {
      const before = seated(in_("Plan"));
      const asked = leadsAfter(before, alpha(in_("Build", quiet)), T + 5000);
      expect(seat(asked), JSON.stringify(quiet)).toMatchObject({ at: HOME });
      expect(seat(asked).draw).toBeUndefined();
      expect(seat(leadsAfter(asked, alpha(in_("Build", quiet)), T + 50_000)).draw).toBeUndefined();
      for (const calm of [{}, RESTING]) {
        expect(seat(leadsAfter(asked, alpha(in_("Build", calm)), T + 60_000)).draw, JSON.stringify(calm)).toMatchObject({ drawAt: T + 60_000 + THERE });
      }
    }
  });

  test("a_phase_changed_and_changed_back_while_the_lead_asks_draws_nothing", () => {
    const before = seated(in_("Plan"));
    const asked = leadsAfter(before, alpha(in_("Build", ASKING)), T + 5000);
    const back = leadsAfter(asked, alpha(in_("Plan", ASKING)), T + 6000);
    expect(seat(leadsAfter(back, alpha(in_("Plan")), T + 7000)).draw).toBeUndefined();
  });

  test("a_lead_that_is_a_newcomer_takes_its_phase_as_seen_and_draws_nothing_until_it_changes", () => {
    const before = seated(in_("Plan"));
    const both = alpha(in_("Plan"), lead("a2", { phase: { phase: "Build", at: 1 } }));
    const seats = leadsAfter(before, both, T + 1);
    expect(seats.get("a2")!.draw).toBeUndefined();
    expect(seats.get("a2")!.phase).toBe("Build");
  });

  test("a_lead_never_moves_to_another_place_during_its_draw_and_the_minimum_stay_counts_from_its_return", () => {
    const start = T + 1000;
    const back = start + THERE + DRAW_MS + BACK;
    let seats = leadsAfter(seated(in_("Plan"), T - 2 * MIN_STAY_MS), alpha(in_("Build")), start);
    // It wants the table by now, and has stood at its desk long enough: but it is drawing.
    seats = leadsAfter(seats, alpha(in_("Build", planning)), start + 1000);
    expect(seat(seats)).toMatchObject({ place: "desk", at: BOARD_EDGE });
    seats = leadsAfter(seats, alpha(in_("Build", planning)), back);
    expect(seat(seats)).toMatchObject({ place: "desk", since: back });
    expect(seat(leadsAfter(seats, alpha(in_("Build", planning)), back + MIN_STAY_MS - 1))).toMatchObject({ place: "desk" });
    expect(seat(leadsAfter(seats, alpha(in_("Build", planning)), back + MIN_STAY_MS))).toMatchObject({ place: "table", since: back + MIN_STAY_MS });
  });

  test("a_resting_lead_draws_and_goes_home_to_rest_there", () => {
    const seats = leadsAfter(seated(in_("Plan", RESTING)), alpha(in_("Build", RESTING)), T + 1);
    expect(seat(seats)).toMatchObject({ at: BOARD_EDGE });
  });
});

describe("nextLeadChange, for a draw", () => {
  const start = T + 1000;
  const changed = () => leadsAfter(seated(in_("Plan")), alpha(in_("Build")), start);

  test("each_part_of_a_draw_is_the_next_change_when_it_comes_due_and_there_is_none_after_the_last", () => {
    const h = alpha(in_("Build"));
    let seats = changed();
    expect(nextLeadChange(seats, h, start)).toBe(start + THERE);
    seats = leadsAfter(seats, h, start + THERE);
    expect(nextLeadChange(seats, h, start + THERE)).toBe(start + THERE + DRAW_MS);
    seats = leadsAfter(seats, h, start + THERE + DRAW_MS);
    expect(nextLeadChange(seats, h, start + THERE + DRAW_MS)).toBe(start + THERE + DRAW_MS + BACK);
    seats = leadsAfter(seats, h, start + THERE + DRAW_MS + BACK);
    expect(nextLeadChange(seats, h, start + THERE + DRAW_MS + BACK)).toBe(Infinity);
  });

  test("a_part_already_due_is_due_now", () => {
    expect(nextLeadChange(changed(), alpha(in_("Build")), start + 10 * THERE)).toBe(start + 10 * THERE);
  });

  test("a_lead_with_a_draw_held_by_its_question_has_no_change_coming", () => {
    const asked = leadsAfter(seated(in_("Plan")), alpha(in_("Build", ASKING)), start);
    expect(nextLeadChange(asked, alpha(in_("Build", ASKING)), start)).toBe(Infinity);
  });
});
