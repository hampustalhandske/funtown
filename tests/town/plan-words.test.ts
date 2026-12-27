import { describe, expect, test } from "vitest";
import type { Next, Plan, SpecState } from "../../server/plan.ts";
import { nextWords, planList, planWords } from "../../web/src/plan-words.ts";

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

describe("planList", () => {
  const list = (states: (SpecState | undefined)[], ago = 2 * 3_600_000) => planList(plan(states, ago), "alpha", NOW);

  test("each_state_and_none_has_its_words_and_chip_and_a_row_per_spec_in_the_files_order", () => {
    // Catches a word or colour out of step with line 2, and rows sorted or numbered by anything but their place.
    const rows = list(["merged", "dropped", "todo", "written", "building", "review", undefined]).rows;
    expect(rows.map((r) => [r.number, r.name, r.state, r.chip, r.ended])).toEqual([
      [1, "Spec 1", "merged", "green", "merged"],
      [2, "Spec 2", "dropped", "grey", "dropped"],
      [3, "Spec 3", "not written", "amber", undefined],
      [4, "Spec 4", "spec written", "blue", undefined],
      [5, "Spec 5", "building", "blue", undefined],
      [6, "Spec 6", "PR open", "blue", undefined],
      [7, "Spec 7", "state unknown", "grey", undefined],
    ]);
  });

  test("a_current_spec_that_is_not_written_and_not_current_is_grey", () => {
    expect(list(["building", "todo"]).rows[1]).toMatchObject({ state: "not written", chip: "grey" });
  });

  const marked = (states: (SpecState | undefined)[]) => list(states).rows.filter((r) => r.current || r.tag).map((r) => [r.number, r.current, r.tag, r.chip]);
  test.each([
    ["first", ["building", "todo"], [[1, true, "now", "amber"]]],
    ["in the middle", ["merged", "review", "todo"], [[2, true, "now", "amber"]]],
    ["without a state among known ones", ["merged", undefined, "todo"], [[2, true, "now", "grey"]]],
    ["none known", [undefined, undefined], []],
    ["none left", ["merged", "dropped"], []],
    ["a plan of one spec", ["written"], [[1, true, "now", "amber"]]],
  ] as const)("the_current_spec_%s_is_the_only_one_marked", (_, states, expected) => {
    // Catches a plan with no known state claiming its first spec, and a done plan marking one.
    expect(marked([...states])).toEqual(expected);
  });

  test("two_specs_with_one_slug_and_name_are_two_rows", () => {
    const same = { name: "Twin", slug: "twin" };
    expect(planList({ name: "stretch", specs: [{ ...same, state: "merged" }, { ...same, state: "todo" }], at: NOW }, "alpha", NOW).rows.map((r) => [r.number, r.current])).toEqual([[1, false], [2, true]]);
  });

  test("a_file_over_3_days_old_has_grey_chips_and_tags_its_current_spec_last_known", () => {
    // Catches "now" claimed from an old file, and the edge moved.
    expect(list(["merged", "building", "review"], 3 * DAY)).toMatchObject({ old: false, rows: [{ chip: "green" }, { chip: "amber", tag: "now" }, { chip: "blue" }] });
    const old = list(["merged", "building", "review"], 3 * DAY + 1);
    expect(old).toMatchObject({ old: true, rows: [{ chip: "grey" }, { chip: "grey", tag: "last known", current: true }, { chip: "grey" }] });
  });

  test("the_foot_says_whose_file_it_is_and_how_old", () => {
    expect(list(["todo"]).from).toBe("From alpha's phase file, written 2 h ago.");
    expect(list(["todo"], 6 * DAY).from).toBe("From alpha's phase file, old: 6 days.");
  });
});
