import { describe, expect, test } from "vitest";
import type { Character, Town } from "../../server/types.ts";
import { urgencyList } from "../../web/src/urgency.ts";
import { costumeOf, departed } from "../../web/src/town/folk.ts";
import { actOf, pose, propsFor, restAngles, roomActOf } from "../../web/src/town/acts.ts";
import { rigOf } from "../../web/src/town/rig.ts";
import { layout } from "../../web/src/town/layout.ts";
import { SQUARE } from "../../web/src/town/island.ts";

import { char, house, lead, parcel, town as townOf } from "./fixtures.ts";

const town = (subagents: Character[]): Town => townOf([house("app", [lead("l1", {}, subagents)], { parcels: [parcel(1, { checks: "none" })] })]);
const place = (t: Town) => layout(t, urgencyList(t, 0), 0, false);
const toSquare = (p: { x: number; z: number }) => Math.hypot(p.x - SQUARE.x, p.z - SQUARE.z);

describe("departed", () => {
  const stuck = { stage: "needs_you", needs: "stuck", since: 1, reason: "x" } as const;
  const at = (helper: Partial<Character>) => place(town([char("helper", { role: "implementer", ...helper })]));
  // A helper that sits stuck on its doorstep and one that works inside, each then finished.
  const [sitting, working, finished] = [at(stuck), at({}), at({ stage: "done" })];

  test("a_finished_subagent_outside_walks_off_toward_the_square_in_its_costume_and_is_gone_at_2_5_seconds", () => {
    const was = sitting.find((p) => p.kind === "hat")!;
    const now = 10_000;
    const shown = departed(sitting, finished, now);
    const leaving = shown.find((p) => p.kind === "hat")!;
    expect(leaving).toMatchObject({ id: "helper", pose: "leave", animal: "beaver", leftAt: now });
    expect(toSquare(leaving.at), "down the lane, toward the square").toBeLessThan(toSquare(was.at) - 2);
    expect(departed(shown, finished, now + 2499).some((p) => p.kind === "hat")).toBe(true);
    expect(departed(departed(shown, finished, now + 2499), finished, now + 2500).some((p) => p.kind === "hat")).toBe(false);
  });

  test("a_subagent_that_leaves_while_inside_is_dropped_at_once_it_leaves_the_room_not_the_lane", () => {
    expect(working.find((p) => p.kind === "hat")).toMatchObject({ pose: "inside" });
    expect(departed(working, finished, 10_000).some((p) => p.kind === "hat")).toBe(false);
    // Nothing else changed, so what is drawn is what is placed.
    expect(departed(working, finished, 10_000)).toEqual(finished);
  });

  test("a_leaver_keeps_the_time_it_left_and_the_spot_it_walks_to_across_frames", () => {
    const first = departed(sitting, finished, 1_000);
    const later = departed(first, finished, 2_000);
    expect(later.find((p) => p.kind === "hat")).toEqual(first.find((p) => p.kind === "hat"));
  });

  test("everyone_still_placed_is_drawn_once_and_a_gone_house_or_parcel_is_never_kept", () => {
    expect(departed(working, working, 0)).toEqual(working);
    const empty: typeof working = [];
    expect(departed(sitting, empty, 0).map((p) => p.kind)).toEqual(["hat"]);
    // Those inside are not kept either: only what stands outside walks off.
    expect(departed(working, empty, 0)).toEqual([]);
  });
});

describe("costumeOf", () => {
  test("a_lead_is_a_cat_in_the_captains_cap_with_scarf_and_apron_whatever_its_role", () => {
    expect(costumeOf(undefined, true)).toEqual({ animal: "cat", hat: "captain", clothes: ["scarf", "apron"] });
    expect(costumeOf("implementer", true)).toEqual({ animal: "cat", hat: "captain", clothes: ["scarf", "apron"] });
  });

  test("each_named_role_is_its_own_animal_in_its_hat_and_clothes", () => {
    expect(costumeOf("implementer", false)).toEqual({ animal: "beaver", hat: "hardhat", clothes: ["toolbelt"] });
    expect(costumeOf("explorer", false)).toEqual({ animal: "hare", hat: "pith", clothes: ["pack"] });
    expect(costumeOf("test-writer", false)).toEqual({ animal: "hedgehog", hat: "toque", clothes: ["white-apron"] });
    expect(costumeOf("reviewer", false)).toEqual({ animal: "owl", hat: "tophat", clothes: [] });
  });

  test("an_unnamed_type_is_the_nearest_animal_in_its_own_types_hat_with_no_clothes", () => {
    expect(costumeOf("general-purpose", false)).toEqual({ animal: "beaver", hat: "straw", clothes: [] });
    expect(costumeOf("Explore", false)).toEqual({ animal: "hare", hat: "pith", clothes: [] });
    expect(costumeOf("Plan", false)).toEqual({ animal: "hare", hat: "wizard", clothes: [] });
    expect(costumeOf("ui-reviewer", false)).toEqual({ animal: "owl", hat: "beret", clothes: [] });
    expect(costumeOf("code-reviewer", false)).toEqual({ animal: "owl", hat: "tophat", clothes: [] });
    expect(costumeOf("e2e-tester", false)).toEqual({ animal: "hedgehog", hat: "cap", clothes: [] });
  });

  test("an_unknown_or_untyped_subagent_is_a_beaver_in_the_cap", () => {
    expect(costumeOf("statusline-setup", false)).toEqual({ animal: "beaver", hat: "cap", clothes: [] });
    expect(costumeOf(undefined, false)).toEqual({ animal: "beaver", hat: "cap", clothes: [] });
  });
});

describe("the room's acts", () => {
  test("a_working_worker_does_its_animals_work_and_an_asking_one_holds_no_slip_while_a_stuck_one_slumps", () => {
    // Catches a room where the asking worker raises a slip (the crown on the board is the one sign) or every worker does the same thing.
    expect(roomActOf({ pose: "work", animal: "beaver", lead: false })).toBe("hammer");
    expect(roomActOf({ pose: "work", animal: "owl", lead: false })).toBe("glass");
    expect(propsFor(roomActOf({ pose: "queue", animal: "beaver", lead: false }), false)).toEqual([]);
    expect(propsFor(roomActOf({ pose: "queue", animal: "cat", lead: true }), false)).toEqual([]);
    expect(roomActOf({ pose: "stuck", animal: "hedgehog", lead: false })).toBe("stuck");
  });

  test("a_lead_at_the_board_draws_with_the_stick_in_its_raised_right_arm_whatever_its_pose_and_no_one_else_does", () => {
    // Catches a lead that plays its clipboard at the board, a draw with no marker in its paw, or an arm that stays down.
    for (const p of ["work", "idle", "queue", "stuck"] as const) expect(roomActOf({ pose: p, animal: "cat", lead: true, place: "board" }), p).toBe("draw");
    expect(roomActOf({ pose: "work", animal: "cat", lead: true, place: "desk" })).toBe("clipboard");
    expect(roomActOf({ pose: "work", animal: "owl", lead: false, place: "board" })).toBe("glass");
    expect(propsFor("draw", false)).toEqual(propsFor("track", false));
    expect(propsFor("draw", false)).toEqual(["stick"]);
    const [drawing, still] = [restAngles(), restAngles()];
    pose(drawing, "draw", 0.7, 0.2);
    pose(still, "stand", 0.7, 0.2);
    expect(drawing.armR.up).toBeLessThan(-1.2);
    expect(drawing.legL).toBe(0);
  });

  test("a_seated_worker_keeps_what_it_holds_but_not_what_stands_on_the_ground_where_its_station_is", () => {
    // Catches a seated beaver's crate floating inside the bench it faces.
    expect(propsFor("hammer", false)).toContain("crate");
    expect(propsFor("hammer", false, { seated: true })).toEqual(["hammer"]);
  });
});

describe("an ended session's look", () => {
  test("it_keeps_the_resting_pose_and_holds_no_letter_where_a_resting_lead_holds_one", () => {
    // Catches an ended session that changes its posture as it greys, or holds the letter a resting lead shows: it has none to give.
    const ended = { pose: "rest" as const, animal: "cat" as const, ended: true as const };
    expect(actOf(ended)).toBe("rest");
    expect(propsFor("rest", false)).toEqual(["letter"]);
    expect(propsFor("rest", false, { ended: true })).toEqual([]);
    // A leaver of any kind still walks off as before.
    expect(actOf({ ...ended, pose: "leave" })).toBe("walk");
  });

  test("its_costume_is_the_same_costume_with_every_colour_faded_toward_grey", () => {
    const costume = costumeOf(undefined, true);
    const [plain, faded] = [rigOf(costume, "#d9462e", 3, []), rigOf(costume, "#d9462e", 3, [], true)];
    expect(faded.parts).toHaveLength(plain.parts.length);
    const saturation = (c: { getHSL: (t: { h: number; s: number; l: number }) => unknown }) => {
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      return hsl.s;
    };
    const mean = (parts: typeof plain.parts) => parts.reduce((sum, p) => sum + saturation(p.colour), 0) / parts.length;
    expect(mean(faded.parts)).toBeLessThan(mean(plain.parts) * 0.6);
    // The project's red on its scarf and apron is no longer there.
    const reds = (parts: typeof plain.parts) => parts.filter((p) => p.colour.getHexString() === "d9462e").length;
    expect(reds(plain.parts)).toBeGreaterThan(0);
    expect(reds(faded.parts)).toBe(0);
  });
});
