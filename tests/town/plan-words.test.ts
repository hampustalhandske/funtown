import { describe, expect, test } from "vitest";
import type { Next, Plan, SpecState } from "../../server/plan.ts";
import { nextWords, planWords } from "../../web/src/plan-words.ts";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

/** A plan "stretch" whose specs are in `states`, named "Spec 1", "Spec 2" and so on, written `ago` ms before NOW. */
const plan = (states: (SpecState | undefined)[], ago = 0): Plan => ({
  name: "stretch",
  specs: states.map((state, i) => ({ name: `Spec ${i + 1}`, ...(state && { state }) })),
  at: NOW - ago,
});

describe("planWords", () => {
  test.each([
    ["todo", "not written"],
    ["written", "spec written"],
    ["building", "building"],
    ["review", "PR open"],
  ] as const)("a_current_spec_in_state_%s_reads_%s_at_its_place", (state, words) => {
    // Catches a state with the wrong word, and a place that counts finished specs instead.
    expect(planWords(plan(["merged", state, "todo"]), NOW)).toEqual({ name: "stretch", text: "spec 2 of 3 · Spec 2", state: words, tail: "", inPlace: true });
  });

  test("a_current_spec_with_no_state_among_known_ones_reads_state_unknown", () => {
    expect(planWords(plan(["dropped", undefined, "todo"]), NOW)).toMatchObject({ text: "spec 2 of 3 · Spec 2", state: "state unknown", inPlace: true });
  });

  test("a_plan_with_no_known_state_gives_its_count_and_no_place", () => {
    // Catches "spec 1 of 3" claimed for a plan whose states Funtown can't read.
    expect(planWords(plan([undefined, undefined, undefined]), NOW)).toEqual({ name: "stretch", text: "· 3 specs · states unknown", tail: "", inPlace: true });
    expect(planWords(plan([undefined]), NOW).text).toBe("· 1 spec · states unknown");
  });

  test.each([
    [["merged", "merged", "dropped"], "· done: 2 merged, 1 dropped"],
    [["merged", "merged"], "· done: 2 merged"],
    [["dropped"], "· done: 1 dropped"],
  ] as const)("a_done_plan_%j_says_what_merged_and_what_was_dropped_and_leaves_the_headings_lines", (states, text) => {
    expect(planWords(plan([...states]), NOW)).toEqual({ name: "stretch", text, tail: "", inPlace: false });
  });

  test("a_plan_over_3_days_old_ends_in_its_age_and_leaves_the_headings_lines", () => {
    expect(planWords(plan(["review"], 19 * DAY + 1), NOW)).toMatchObject({ state: "PR open", tail: " · old: 19 days", inPlace: false });
    expect(planWords(plan(["merged"], 4 * DAY), NOW)).toMatchObject({ text: "· done: 1 merged", tail: " · old: 4 days", inPlace: false });
    expect(planWords(plan(["todo"], 3 * DAY), NOW)).toMatchObject({ tail: "", inPlace: true });
  });
});

describe("nextWords", () => {
  const next = (over: Partial<Next>): Next => ({ recipe: "Write the spec", at: NOW, ...over });

  test("the_label_then_each_value_in_the_files_order_then_each_refused_blank", () => {
    // Catches values sorted by their blank's name, and a refused blank that goes unsaid.
    const said = nextWords(next({ blanks: { spec: "plan-and-next", effort: "fourth-stretch" }, refused: ["branch", "note"] }), NOW);
    expect(said).toEqual({ text: "next: Write the spec · plan-and-next · fourth-stretch · branch left for you · note left for you", old: false });
  });

  test("a_label_alone_is_the_whole_line_and_a_blank_called_constructor_shows_its_value", () => {
    expect(nextWords(next({}), NOW).text).toBe("next: Write the spec");
    expect(nextWords(next({ blanks: { constructor: "x" } }), NOW).text).toBe("next: Write the spec · x");
  });

  test("an_odd_label_is_shown_on_one_line_without_its_unseen_characters", () => {
    // Catches a label shown as written: a line end or a text-direction mark from a file reordering the line.
    expect(nextWords(next({ recipe: "Ship\n\u202eit\t now" }), NOW).text).toBe("next: Ship it now");
  });

  test("a_step_from_a_file_over_3_days_old_is_old", () => {
    expect(nextWords(next({ at: NOW - 3 * DAY - 1 }), NOW).old).toBe(true);
    expect(nextWords(next({ at: NOW - 3 * DAY }), NOW).old).toBe(false);
  });
});
