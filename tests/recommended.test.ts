import { describe, expect, test } from "vitest";
import { blankOf, blanksOf, DAY_MS, fillPrompt, isOldPhase, matchRecipe, picture, planMoved, startedAt, type HouseNow, type Start } from "../server/recommended.ts";
import type { Plan, SpecState } from "../server/plan.ts";

const NOW = 1_800_000_000_000;

describe("blanksOf", () => {
  test("names come in order of first use, a repeat once", () => {
    expect(blanksOf("{spec} then {ticket-2} then {spec}")).toEqual(["spec", "ticket-2"]);
  });

  test("{house} has no field", () => {
    expect(blanksOf("in {house} do {spec}")).toEqual(["spec"]);
  });

  test("names that are not blanks are left alone", () => {
    expect(blanksOf("{Spec} {1x} {} {a_b} { a } {a b} {-a}")).toEqual([]);
  });
});

describe("fillPrompt", () => {
  test("each blank gets its field, {house} the folder", () => {
    expect(fillPrompt("{spec} in {house}, {spec} again", { spec: "S" }, "/p")).toBe("S in /p, S again");
  });

  test("an empty or missing field leaves its blank", () => {
    expect(fillPrompt("{a} {b}", { a: "" }, "/p")).toBe("{a} {b}");
  });

  test("a value holding a blank is never filled again", () => {
    expect(fillPrompt("{a} {b}", { a: "{b}", b: "B" }, "/p")).toBe("{b} B");
    expect(fillPrompt("{a}", { a: "{house}" }, "/p")).toBe("{house}");
  });

  test("a blank named like an object property is left alone", () => {
    expect(fillPrompt("{constructor}", {}, "/p")).toBe("{constructor}");
  });
});

describe("blankOf", () => {
  test("a blank is read by its own key, so one called constructor is empty until filled", () => {
    expect(blankOf({}, "constructor")).toBe("");
    expect(blankOf({ constructor: "v" }, "constructor")).toBe("v");
  });
});

describe("isOldPhase", () => {
  test("a_file_written_exactly_3_days_ago_is_not_old_and_one_ms_more_is", async () => {
    // Catches the edge drifting to "3 days or more".
    expect(isOldPhase(NOW - 3 * DAY_MS, NOW)).toBe(false);
    expect(isOldPhase(NOW - 3 * DAY_MS - 1, NOW)).toBe(true);
  });

  test("a_file_written_just_now_or_in_the_pages_future_is_not_old", async () => {
    expect(isOldPhase(NOW, NOW)).toBe(false);
    expect(isOldPhase(NOW + 5 * DAY_MS, NOW)).toBe(false);
  });
});

describe("matchRecipe", () => {
  const recipes = [{ label: "Write the sp\u00e9c", prompt: "one" }, { label: "Run", prompt: "two" }, { label: "Run", prompt: "three" }];

  test.each([
    ["the same label", "Run", "two"],
    ["a label typed with a combining accent", "Write the spe\u0301c", "one"],
    ["runs of white space and ends", "  Write \t the\u00a0\nsp\u00e9c ", "one"],
  ])("%s", (_name, label, prompt) => {
    expect(matchRecipe(recipes, label)?.prompt).toBe(prompt);
  });

  test.each(["run", "Ru n", "Walk", ""])("nothing for %j: case and words count", (label) => {
    expect(matchRecipe(recipes, label)).toBeUndefined();
  });
});

/** A plan named "p" with one spec per state, slugs s0, s1 and on. */
const plan = (...states: (SpecState | undefined)[]): Plan => ({ name: "p", at: 1, specs: states.map((state, i) => ({ name: `S${i}`, slug: `s${i}`, state })) });

describe("picture", () => {
  test("a spec goes by its slug, else its name cut at 64 characters, and a missing state is null", () => {
    const long = "\u{1F600}".repeat(70);
    expect(picture({ name: "p", at: 1, specs: [{ name: "One", slug: "one", state: "todo" }, { name: long }] })).toEqual({
      name: "p",
      specs: [["one", "todo"], ["\u{1F600}".repeat(64), null]],
    });
  });

  test("no plan has no picture", () => {
    expect(picture(undefined)).toBeUndefined();
  });
});

describe("planMoved", () => {
  const start = { at: 100, plan: picture(plan("merged", "todo")) };
  /** The house with the plan of the start, a next step written at 50, then `over`. */
  const house = (over: Partial<Parameters<typeof planMoved>[1]> = {}) => ({ plan: plan("merged", "todo"), next: { recipe: "r", at: 50 }, ...over });

  test.each([
    ["a merge after the start and no next step", start, house({ lastMerged: { at: 110 }, next: undefined }), false],
    ["a spec that lost its state", start, house({ plan: plan("merged", undefined) }), true],
    ["a spec removed", start, house({ plan: plan("merged") }), false],
    ["no plan at the start nor now", { at: 100 }, house({ plan: undefined }), false],
  ])("%s", (_name, started, now, moved) => {
    expect(planMoved(started, now)).toBe(moved);
  });

  test("of two specs with one key the first counts", () => {
    const two = (first: SpecState, second: SpecState): Plan => ({ name: "p", at: 1, specs: [{ name: "a", state: first }, { name: "a", state: second }] });
    const at = { at: 100, plan: picture(two("todo", "written")) };
    expect(planMoved(at, { plan: two("todo", "merged") })).toBe(false);
    expect(planMoved(at, { plan: two("merged", "written") })).toBe(true);
  });
});

describe("startedAt", () => {
  const prompt = "{spec} {effort} {constructor}";
  const step = (blanks: Record<string, string> = { spec: "s1", effort: "p" }, at = 50, recipe = "Write the spec") => ({ recipe, blanks, at });
  const house = (over: HouseNow = {}): HouseNow => ({ next: step(), plan: plan("merged", "todo"), lastMerged: { at: 50 }, ...over });
  /** A start at 100 of the step as `house()` names it, by session "a". */
  const start = (over: Partial<Start> = {}): Start => ({ at: 100, shortId: "a", recipe: "Write the spec", named: step().blanks, blanks: step().blanks, plan: picture(plan("merged", "todo")), ...over });
  const merged = (at: number, fileAt = at + 10) => house({ lastMerged: { at }, next: step(undefined, fileAt) });
  const renamed: Plan = { name: "p", at: 2, specs: [{ name: "x", slug: "s0", state: "merged" }, { name: "y", slug: "s1", state: "todo" }] };
  const typed = start({ named: { spec: "s1" } });
  const noPlan = start({ plan: undefined });

  test.each<[string, Start, HouseNow, number | undefined, string[]?]>([
    ["just started", start(), house(), 100],
    ["a phase move rewrote the file, step the same", start(), house({ next: step(undefined, 200) }), 100],
    ["after a restart, the line read back", JSON.parse(JSON.stringify(start())), house(), 100],
    ["a merge read late: merged at 90, started at 100", start(), merged(90), 100],
    ["a merge after the start", start(), merged(110), undefined],
    ["a merge after, the file not caught up", start(), merged(200, 50), 100],
    ["a merge after, its session still at work", start(), merged(110), 100, ["a"]],
    ["a merge after, another session at work", start(), merged(110), undefined, ["b"]],
    ["the plan's spec moved, step still named", start(), house({ plan: plan("merged", "written") }), undefined],
    ["a spec added at the end", start(), house({ plan: plan("merged", "todo", "todo") }), 100],
    ["a spec renamed, same slug", start(), house({ plan: renamed }), 100],
    ["another plan", start(), house({ plan: { ...plan("merged", "todo"), name: "q" } }), undefined],
    ["the plan gone for a poll", start(), house({ plan: undefined }), 100],
    ["no next step", start(), house({ next: undefined }), undefined],
    ["another label", start(), house({ next: step(undefined, 50, "Run") }), undefined],
    ["a value I typed over the file's, now in the file", start({ blanks: { spec: "s9", effort: "p" } }), house({ next: step({ spec: "s9", effort: "p" }) }), undefined],
    ["another value", start(), house({ next: step({ spec: "s2", effort: "p" }) }), undefined],
    ["an unused blank added", start(), house({ next: step({ spec: "s1", effort: "p", x: "1" }) }), 100],
    ["a label with other spaces and another form", start({ recipe: "Write  the sp\u00e9c" }), house({ next: step({ spec: "s1" }, 50, "Write the spe\u0301c") }), 100],
    ["a move seen by a poll, the states back since, also after a restart", start({ over: true }), house(), undefined],
    ["a move seen by a poll, its session still at work", start({ over: true }), house(), 100, ["a"]],
    ["the file completes a blank with what I typed", typed, house(), 100],
    ["the file completes it with another word", typed, house({ next: step({ spec: "s1", effort: "z" }) }), undefined],
    ["a blank called constructor with no value at the start", start({ named: {}, blanks: {} }), house({ next: step({ constructor: "v" }) }), undefined],
    ["no plan at the start, then a plan", noPlan, house(), undefined],
    ["I changed a value and started, the file unchanged", start({ blanks: { spec: "s1", effort: "m" } }), house(), 100],
    ["pictured at the start as the file already had it", start({ plan: picture(plan("merged", "merged")) }), house({ plan: plan("merged", "merged") }), 100],
    ["a start of a step the file no longer named", start({ offer: "changed" }), house(), undefined],
    ["a start that may have started anyway, with no session", start({ shortId: undefined }), house(), 100, ["a"]],
  ])("%s", (_name, record, now, at, atWork = []) => {
    expect(startedAt([record], prompt, now, new Set(atWork))).toBe(at);
  });

  test("with several that count, the newest gives the time, whatever their order", () => {
    const starts = [start({ at: 300 }), start({ at: 200 }), start({ at: 400, offer: "changed" })];
    expect(startedAt(starts, prompt, house(), new Set())).toBe(300);
  });
});
