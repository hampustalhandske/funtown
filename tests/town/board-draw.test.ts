import { describe, expect, test } from "vitest";
import type { Lead } from "../../server/types.ts";
import { holdUntil, inkedAt, shownAfter, type Shown } from "../../web/src/town/board-draw.ts";
import { DRAW_MS, leadsAfter } from "../../web/src/town/lead-places.ts";
import { boardOf, type Picture } from "../../web/src/town/trail.ts";
import { alpha, BOARD_NOW, house, lead, phased } from "./fixtures.ts";

// The board's draw-on: what the board shows while a lead walks to it, how the ink eases on, and what jumps.

const STEPS = ["Goal", "Map", "Spec", "Build", "Review", "PR"];
/** The board of a house whose phase is `phase` among `STEPS` (no cards, no leads). */
const at = (phase: string): Picture => boardOf(phased(STEPS, { phase }), false, BOARD_NOW);
const [MAP, SPEC, BUILD] = [at("Map"), at("Spec"), at("Build")];
const T = 5_000_000;
const settled = (picture: Picture): Shown => ({ picture, goal: picture, ink: null });

describe("inkedAt", () => {
  test("the_ink_starts_at_the_old_share_ends_at_the_new_one_after_the_draw_and_never_leaves_between", () => {
    expect(inkedAt(0.2, 0.6, T, T)).toBe(0.2);
    expect(inkedAt(0.2, 0.6, T, T + DRAW_MS)).toBeCloseTo(0.6, 10);
    expect(inkedAt(0.2, 0.6, T, T + 10 * DRAW_MS)).toBeCloseTo(0.6, 10);
    expect(inkedAt(0.2, 0.6, T, T - 500)).toBe(0.2);
  });

  test("the_ink_eases_in_and_out_and_only_ever_grows", () => {
    // Catches a linear ink (its tenth is a tenth of the way) and one that goes back and forth.
    expect(inkedAt(0, 1, T, T + DRAW_MS / 2)).toBeCloseTo(0.5, 10);
    expect(inkedAt(0, 1, T, T + DRAW_MS / 10)).toBeLessThan(0.05);
    expect(inkedAt(0, 1, T, T + (9 * DRAW_MS) / 10)).toBeGreaterThan(0.95);
    let last = 0;
    for (let ms = 0; ms <= DRAW_MS; ms += 50) {
      const share = inkedAt(0, 1, T, T + ms);
      expect(share).toBeGreaterThanOrEqual(last);
      last = share;
    }
  });
});

describe("shownAfter", () => {
  test("a_room_just_opened_shows_the_board_as_it_is_with_no_draw_on", () => {
    expect(shownAfter(null, BUILD, null, T)).toEqual(settled(BUILD));
  });

  test("the_same_picture_changes_nothing", () => {
    const before = settled(SPEC);
    expect(shownAfter(before, structuredClone(SPEC), null, T)).toBe(before);
  });

  test("a_new_picture_that_no_lead_draws_draws_on_at_once_its_ink_easing_from_the_old_share_to_the_new_with_the_cap_on_the_old_stop", () => {
    const shown = shownAfter(settled(MAP), SPEC, null, T);
    expect(shown.ink).toEqual({ from: MAP.inked, to: SPEC.inked, startedAt: T });
    expect(shown.goal).toBe(SPEC);
    expect(shown.picture).toEqual({ ...SPEC, cap: MAP.cap });
    expect(MAP.cap).not.toEqual(SPEC.cap);
  });

  test("the_ink_runs_for_the_draw_and_then_the_cap_sits_on_the_new_stop", () => {
    const drawing = shownAfter(settled(MAP), SPEC, null, T);
    expect(shownAfter(drawing, SPEC, null, T + DRAW_MS - 1)).toBe(drawing);
    const done = shownAfter(drawing, SPEC, null, T + DRAW_MS);
    expect(done).toEqual(settled(SPEC));
  });

  test("a_picture_held_for_a_lead_walking_to_the_board_is_not_shown_until_the_lead_is_there", () => {
    // Catches a trail inked before the lead who draws it has reached the board.
    const before = settled(MAP);
    expect(shownAfter(before, SPEC, T + 1000, T)).toBe(before);
    expect(shownAfter(before, SPEC, T + 1000, T + 999)).toBe(before);
    expect(shownAfter(before, SPEC, Infinity, T + 5000)).toBe(before);
    expect(shownAfter(before, SPEC, T + 1000, T + 1000).ink).toEqual({ from: MAP.inked, to: SPEC.inked, startedAt: T + 1000 });
  });

  test("a_held_board_takes_the_newest_picture_when_the_hold_ends", () => {
    const held = shownAfter(settled(MAP), SPEC, T + 1000, T);
    const shown = shownAfter(held, BUILD, T + 1000, T + 1000);
    expect(shown.ink).toEqual({ from: MAP.inked, to: BUILD.inked, startedAt: T + 1000 });
  });

  test("a_step_back_takes_the_shorter_ink_at_once_whether_or_not_a_lead_draws", () => {
    const before = settled(BUILD);
    expect(shownAfter(before, MAP, null, T)).toEqual(settled(MAP));
    expect(shownAfter(before, MAP, T + 1000, T)).toBe(before);
    expect(shownAfter(before, MAP, T + 1000, T + 1000)).toEqual(settled(MAP));
  });

  test("a_change_that_inks_no_more_of_the_road_shows_at_once_with_no_draw_on", () => {
    // A card puts the crown on the current stop: the road is as long as before.
    const carded = boardOf(phased(STEPS, { phase: "Spec" }), true, BOARD_NOW);
    expect(carded.inked).toBe(SPEC.inked);
    expect(shownAfter(settled(SPEC), carded, null, T)).toEqual(settled(carded));
  });

  test("a_new_picture_while_the_ink_runs_goes_on_from_the_share_the_ink_has_reached_and_a_shorter_one_jumps", () => {
    const drawing = shownAfter(settled(MAP), SPEC, null, T);
    const halfway = inkedAt(MAP.inked, SPEC.inked, T, T + DRAW_MS / 2);
    const onward = shownAfter(drawing, BUILD, null, T + DRAW_MS / 2);
    expect(onward.ink).toEqual({ from: halfway, to: BUILD.inked, startedAt: T + DRAW_MS / 2 });
    expect(onward.picture.cap).toEqual(MAP.cap);
    expect(shownAfter(drawing, at("Goal"), null, T + 100)).toEqual(settled(at("Goal")));
  });
});

describe("holdUntil", () => {
  const T0 = 1_000_000;
  const phase = (name: string, over: Partial<Lead> = {}, id = "a1"): Lead => lead(id, { phase: { phase: name, at: 1 }, ...over });
  const ASKING = { stage: "needs_you", needs: "question", since: 5 } as const;
  const walking = () => {
    const [before, after] = [house("alpha", [phase("Plan")]), house("alpha", [phase("Build")])];
    return { house: after, seats: leadsAfter(leadsAfter(new Map(), before, T0), after, T0 + 1000) };
  };

  test("nothing_is_held_with_no_lead_or_no_change", () => {
    expect(holdUntil(new Map(), alpha(), T0)).toBeNull();
    const h = house("alpha", [phase("Plan")]);
    expect(holdUntil(leadsAfter(new Map(), h, T0), h, T0)).toBeNull();
  });

  test("the_board_is_held_until_the_lead_walking_to_it_arrives_and_not_after", () => {
    const { house: h, seats } = walking();
    const drawAt = seats.get("a1")!.draw!.drawAt;
    expect(holdUntil(seats, h, T0 + 1000)).toBe(drawAt);
    expect(holdUntil(leadsAfter(seats, h, drawAt), h, drawAt)).toBeNull();
  });

  test("the_board_is_held_without_an_end_while_a_draw_waits_on_a_lead_that_asks_or_one_more_waits_on_a_draw", () => {
    const asked = house("alpha", [phase("Build", ASKING)]);
    const waiting = leadsAfter(leadsAfter(new Map(), house("alpha", [phase("Plan")]), T0), asked, T0 + 1000);
    expect(holdUntil(waiting, asked, T0 + 1000)).toBe(Infinity);
    const { seats } = walking();
    const more = house("alpha", [phase("Ship")]);
    const queued = leadsAfter(seats, more, T0 + 2000);
    expect(holdUntil(queued, more, T0 + 2000)).toBe(Infinity);
  });

  test("the_first_arrival_among_several_leads_ends_the_hold", () => {
    const [before, after] = [house("alpha", [phase("Plan"), phase("Plan", {}, "a2")]), house("alpha", [phase("Build"), phase("Build", ASKING, "a2")])];
    const seats = leadsAfter(leadsAfter(new Map(), before, T0), after, T0 + 1000);
    expect(holdUntil(seats, after, T0 + 1000)).toBe(seats.get("a1")!.draw!.drawAt);
  });
});
