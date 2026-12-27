import { describe, expect, test } from "vitest";
import type { Recipe } from "../../server/recipes.ts";
import { blankOf, fillPrompt } from "../../server/recommended.ts";
import type { House } from "../../server/types.ts";
import { changedWords, enterWaits, fieldMark, followStep, mergedWords, stepSent, tagWords, unmatchedWords, type RecommendedRow } from "../../web/src/recommended-row.ts";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 86_400_000;

const BUILD: Recipe = { label: "Build it", prompt: "Build {spec} with {effort} in {house}" };
const PLAIN: Recipe = { label: "Plain step", prompt: "Do the plain thing" };
const RECIPES = [PLAIN, BUILD];
const next = (over: Partial<NonNullable<House["next"]>> = {}) => ({ recipe: "Build it", blanks: { spec: "alpha" }, at: NOW - MIN, ...over });
const house = (over: Partial<House> = {}): House => ({ project: "a", cwd: "/work/a", leads: [], next: next(), recommended: {}, ...over });
const started = (ago: number) => ({ recommended: { started: NOW - ago } });
/** The row as an untouched pane first shows it for `over`. */
const arrival = (over: Partial<House> = {}) => followStep(undefined, house(over), RECIPES, false, NOW)!;

describe("the tag, and whether the row is open on arrival", () => {
  test.each<[string, Partial<House>, string, string | undefined, boolean]>([
    ["fresh_and_not_started", {}, "next step", undefined, true],
    ["fresh_and_started", started(5 * MIN), "started 5 min ago", undefined, false],
    ["old_and_not_started", { next: next({ at: NOW - 6 * DAY }) }, "last known, 6 days old", undefined, true],
    ["old_and_started", { next: next({ at: NOW - 6 * DAY }), ...started(5 * DAY) }, "last known, 6 days old", "started 5 days ago", true],
    ["fresh_and_on_its_way_from_another_page", { recommended: { starting: true } }, "next step", undefined, true],
  ])("%s", (_what, over, tag, also, open) => {
    const row = arrival(over);
    expect(tagWords(row, NOW)).toEqual({ tag, also });
    expect(row.open).toBe(open);
  });
});

describe("the row follows the file until the pane is touched", () => {
  const follow = (from: Partial<House>, to: Partial<House>, touched: boolean) => followStep(arrival(from), house(to), RECIPES, touched, NOW);
  const other = { next: next({ recipe: "Plain step", blanks: undefined }) };

  test("no_row_without_a_next_step_or_a_recipe_it_matches", () => {
    expect(arrival({ next: undefined })).toBeUndefined();
    expect(arrival({ next: next({ recipe: "Gone" }) })).toBeUndefined();
  });
  test("untouched_another_step_replaces_it_and_arrives_as_new", () => {
    expect(follow(started(MIN), other, false)).toMatchObject({ recipe: PLAIN, open: true });
    expect(follow({}, { ...other, ...started(MIN) }, false)).toMatchObject({ recipe: PLAIN, open: false });
    expect(follow({}, { next: undefined }, false)).toBeUndefined();
  });
  test("untouched_a_started_step_that_turns_ready_opens_and_an_open_one_that_becomes_started_stays_open", () => {
    expect(follow(started(MIN), {}, false)).toMatchObject({ open: true, started: undefined });
    expect(follow({}, started(MIN), false)).toMatchObject({ open: true, started: NOW - MIN });
  });
  test("a_state_that_knows_no_recipe_for_the_step_for_a_poll_does_not_make_a_started_step_ready", () => {
    expect(follow(started(MIN), { recommended: undefined }, false)).toMatchObject({ open: false, started: NOW - MIN });
  });
  test("touched_a_step_that_first_matches_arrives_folded", () => {
    expect(followStep(undefined, house(), RECIPES, true, NOW)).toMatchObject({ recipe: BUILD, open: false });
  });
  test.each<[string, Partial<House>, RecommendedRow["changed"]]>([
    ["another_label", other, "another"],
    ["another_label_that_matches_nothing", { next: next({ recipe: "Gone" }) }, "another"],
    ["another_value", { next: next({ blanks: { spec: "beta" } }) }, "another"],
    ["a_value_gone", { next: next({ blanks: undefined }) }, "another"],
    ["another_refused_blank", { next: next({ refused: ["effort"] }) }, "another"],
    ["no_next_step", { next: undefined }, "gone"],
    ["another_reason_and_time", { next: next({ why: "Because.", at: NOW }) }, undefined],
    ["the_label_in_other_spaces", { next: next({ recipe: "Build  it" }) }, undefined],
    ["another_value_for_a_blank_the_prompt_lacks", { next: next({ blanks: { spec: "alpha", other: "x" } }) }, undefined],
  ])("touched_the_row_stays_and_is_told_of_%s", (_what, to, changed) => {
    const row = follow({}, { ...to, ...started(MIN) }, true)!;
    expect(row).toMatchObject({ recipe: BUILD, open: true });
    expect(blankOf(row.next.blanks ?? {}, "spec")).toBe("alpha");
    expect(row.changed).toBe(changed);
    // What the State says of another step is never said of this one.
    expect(row.started).toBe(changed ? undefined : NOW - MIN);
  });
  test("touched_the_tag_follows_the_file_and_a_step_named_again_is_no_change", () => {
    const held = follow({}, other, true);
    const back = followStep(held, house({ next: next({ at: NOW - 6 * DAY }) }), RECIPES, true, NOW)!;
    expect(back.changed).toBeUndefined();
    expect(tagWords(back, NOW).tag).toBe("last known, 6 days old");
  });
  test("each_change_has_its_sentence", () => {
    expect(changedWords("another")).toBe("The phase file now names another next step. Close and open this pane to see it.");
    expect(changedWords("gone")).toBe("The phase file no longer names this step.");
  });
});

test.each<[string, number, number, boolean]>([
  ["a_merge_after_the_start_under_an_older_file", 5, 20, true],
  ["a_merge_before_the_start", 15, 20, false],
  ["a_merge_the_file_has_caught_up_with", 5, 2, false],
])("the_row_says_the_file_is_behind_only_for_%s", (_what, mergedAgo, fileAgo, says) => {
  const lastMerged = { number: 71, title: "T", url: "https://example.test/pull/71", at: NOW - mergedAgo * MIN };
  const words = "#71 merged since, and the phase file hasn't caught up. It moves when a session starts here or main is pulled.";
  expect(mergedWords(arrival({ next: next({ at: NOW - fileAgo * MIN }), ...started(10 * MIN) }), lastMerged)).toBe(says ? words : undefined);
});

test.each<[string, string, string, string | undefined, string | undefined]>([
  ["the_files_value", "spec", "alpha", "filled", "from the next step"],
  ["a_changed_value", "spec", "beta", undefined, undefined],
  ["a_cleared_value", "spec", "", undefined, undefined],
  ["a_refused_blank", "effort", "", "left", "left for you: its value wasn't one short word"],
  ["a_blank_not_given", "other", "", "left", "left for you: the next step doesn't give it"],
  ["a_blank_called_constructor", "constructor", "", "left", "left for you: the next step doesn't give it"],
  ["a_typed_blank", "effort", "high", undefined, undefined],
])("a_field_with_%s_is_marked_so", (_what, name, value, look, words) => {
  expect(fieldMark(next({ refused: ["effort"] }), name, value)).toEqual(look && { look, words });
});

describe("how the prompt was sent", () => {
  /** What the row posts with the file's `spec` alpha and `effort` left, its fields holding `typed` over that, and the prompt they fill, or `text`. */
  const posted = (typed: Record<string, string>, text?: string) => {
    const values = { spec: "alpha", ...typed };
    return stepSent(BUILD, next(), values, text ?? fillPrompt(BUILD.prompt, values, "/work/a"), "/work/a");
  };
  test.each<[string, ReturnType<typeof posted>, string, Record<string, string>]>([
    ["a_left_blank_typed", posted({ effort: "high" }), "filled", { spec: "alpha", effort: "high" }],
    ["a_left_blank_typed_with_more_than_a_short_value", posted({ effort: "very high" }), "filled", { spec: "alpha" }],
    ["a_filled_blank_changed", posted({ spec: "beta", effort: "high" }), "edited", { spec: "beta", effort: "high" }],
    ["a_filled_blank_typed_over_with_itself", posted({ spec: "alpha", effort: "high" }), "filled", { spec: "alpha", effort: "high" }],
    ["a_prompt_changed_by_hand", posted({ effort: "high" }, "Build alpha"), "edited", { spec: "alpha", effort: "high" }],
    ["a_prompt_changed_by_hand_and_back", posted({ effort: "high" }, "Build alpha with high in /work/a"), "filled", { spec: "alpha", effort: "high" }],
  ])("%s", (_what, step, sent, blanks) => {
    expect(step).toEqual({ row: "recommended", sent, blanks });
  });

  const ONE: Recipe = { label: "Build it", prompt: "Build {spec}" };
  test.each<[string, Recipe, Record<string, string>, string, string, Record<string, string>]>([
    ["every_blank_as_the_file_gave_it", ONE, { spec: "alpha" }, "Build alpha", "named", { spec: "alpha" }],
    ["no_blank_at_all", PLAIN, {}, "Do the plain thing", "named", {}],
    ["the_files_prompt_typed_back_over_a_changed_field", ONE, { spec: "beta" }, "Build alpha", "named", { spec: "alpha" }],
  ])("%s", (_what, recipe, values, text, sent, blanks) => {
    expect(stepSent(recipe, next({ blanks: { spec: "alpha", unused: "x" } }), values, text, "/work/a")).toEqual({ row: "recommended", sent, blanks });
  });

  test("at_most_8_blanks_the_named_and_refused_first_and_no_name_over_64_characters", () => {
    const names = ["a", "b", "c", "d", "e", "f", "g", "h", "named", "refused"];
    const long = "l".repeat(65);
    const recipe = { label: "Build it", prompt: [long, ...names].map((n) => `{${n}}`).join(" ") };
    const values = Object.fromEntries([long, ...names].map((n) => [n, "v"]));
    const { blanks } = stepSent(recipe, next({ blanks: { named: "v" }, refused: ["refused"] }), values, "by hand", "/work/a");
    expect(Object.keys(blanks!)).toEqual(["named", "refused", "a", "b", "c", "d", "e", "f"]);
  });
});

test.each<[string, Partial<House>, Partial<Parameters<typeof enterWaits>[1]>, string | undefined]>([
  ["nothing_on_a_ready_open_row", {}, {}, undefined],
  ["a_start_on_its_way_first", { next: next({ at: NOW - 6 * DAY }) }, { starting: true, picked: "another" }, "starting"],
  ["another_open_row_before_an_old_file", { next: next({ at: NOW - 6 * DAY }) }, { picked: "another" }, "another"],
  ["an_old_file_before_a_started_step", { next: next({ at: NOW - 6 * DAY }), ...started(DAY) }, {}, "old"],
  ["a_started_step_before_its_fold", started(MIN), { picked: "none" }, "started"],
  ["a_ready_row_that_is_folded", {}, { picked: "none", text: "" }, "folded"],
  ["a_blank_left", {}, { text: "Build alpha with {effort}" }, "blank"],
  ["an_empty_prompt", {}, { text: " " }, "empty"],
])("enter_waits_on_%s", (_what, over, at, why) => {
  expect(enterWaits(arrival(over), { now: NOW, starting: false, picked: "this", text: "Build alpha with high", ...at })).toBe(why);
});

test("enter_waits_on_a_changed_step_before_its_old_file", () => {
  const held = followStep(arrival({ next: next({ at: NOW - 6 * DAY }) }), house({ next: undefined }), RECIPES, true, NOW)!;
  expect(enterWaits(held, { now: NOW, starting: false, picked: "this", text: "x" })).toBe("changed");
});

test.each([
  ["Build it,\nshort", 'The next step names "Build it, short", which isn\'t in /r.json. Nothing is picked.'],
  ["\u200b\u2060", "The next step names a recipe by a label with no visible characters. Nothing is picked."],
])("a_label_that_matches_nothing_is_said_on_one_line", (label, words) => {
  expect(unmatchedWords(label, "/r.json")).toBe(words);
});
