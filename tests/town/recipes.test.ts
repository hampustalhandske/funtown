import { describe, expect, test } from "vitest";
import { OLD_PHASE_MS } from "../../web/src/phase-words.ts";
import type { Recipe } from "../../server/recipes.ts";
import { blanksOf, fillPrompt, orderRows, ownStart, startWait } from "../../web/src/recipes.ts";

const NOW = 10 * OLD_PHASE_MS;
const fresh = (phase: string, over: { at?: number } = {}) => ({ phase, at: NOW - 1000, ...over });
const recipe = (label: string, over: Partial<Recipe> = {}): Recipe => ({ label, prompt: `do ${label}`, ...over });
const labels = (rows: ReturnType<typeof orderRows>) => rows.map((r) => (r.kind === "own" ? "OWN" : `${r.fits ? "+" : "-"}${r.recipe.label}`));

describe("orderRows", () => {
  const recipes = [recipe("a", { phases: ["Build"] }), recipe("b", { phases: ["Plan"] }), recipe("c"), recipe("d", { phases: ["plan", "Review"] })];

  test("recipes that fit the phase come first, the rest keep file order, own prompt is last", () => {
    expect(labels(orderRows(recipes, fresh("Plan"), NOW))).toEqual(["+b", "+d", "-a", "-c", "OWN"]);
  });

  test("the phase name is compared without case", () => {
    expect(labels(orderRows(recipes, fresh("pLAN"), NOW))).toEqual(["+b", "+d", "-a", "-c", "OWN"]);
  });

  test("an old phase file fits nothing", () => {
    expect(labels(orderRows(recipes, fresh("Plan", { at: NOW - OLD_PHASE_MS - 1 }), NOW))).toEqual(["-a", "-b", "-c", "-d", "OWN"]);
  });

  test("a phase file written exactly at the old limit still fits", () => {
    expect(labels(orderRows(recipes, fresh("Plan", { at: NOW - OLD_PHASE_MS }), NOW))[0]).toBe("+b");
  });

  test("a house with no phase file fits nothing", () => {
    expect(labels(orderRows(recipes, undefined, NOW))).toEqual(["-a", "-b", "-c", "-d", "OWN"]);
  });

  test("no recipes leaves only the own prompt", () => {
    expect(labels(orderRows([], fresh("Plan"), NOW))).toEqual(["OWN"]);
  });
});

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

describe("startWait", () => {
  const [picked, own] = orderRows([recipe("r", { prompt: "{one} and {two}" })], undefined, NOW);

  test("names the first of the recipe's blanks still in the text", () => {
    expect(startWait(picked, "x {two} y {one}")).toBe("Fill one first");
    expect(startWait(picked, "x {two}")).toBe("Fill two first");
  });

  test("nothing to wait on once every blank is filled", () => {
    expect(startWait(picked, "x y")).toBeUndefined();
  });

  test("a blank typed into the box that the recipe does not have does not wait", () => {
    expect(startWait(picked, "x y {other}")).toBeUndefined();
  });

  test("an empty prompt waits on a recipe, not on the own row, which starts a plain lead", () => {
    expect(startWait(picked, "  \n")).toBe("Write a prompt first");
    expect(startWait(own, "")).toBeUndefined();
  });

  test("the own prompt waits on nothing but a prompt in its own worktree", () => {
    expect(startWait(own, "use {anything}")).toBeUndefined();
    expect(startWait(own, "")).toBeUndefined(); // not chosen: the place is the house
    expect(startWait(own, "  ", "house")).toBeUndefined();
    expect(startWait(own, " \n", "run")).toBe("Write a prompt first, or pick in the house");
    expect(startWait(own, "x", "run")).toBeUndefined();
  });
});

describe("ownStart: the own row's table, each row by place, line and call", () => {
  const PLAIN_FOLDER = "Starts a plain lead in alpha's own folder.";
  const WORKTREE = "Starts a run in its own worktree.";
  const cases: [string, Parameters<typeof ownStart>[0], string, ReturnType<typeof ownStart>][] = [
    ["empty, not chosen", undefined, "", { place: "house", call: "sessions", line: `${PLAIN_FOLDER} With a prompt it starts a run in its own worktree, unless you pick where.` }],
    ["spaces, not chosen", undefined, "  \n ", { place: "house", call: "sessions", line: `${PLAIN_FOLDER} With a prompt it starts a run in its own worktree, unless you pick where.` }],
    ["empty, house", "house", "", { place: "house", call: "sessions", line: PLAIN_FOLDER }],
    ["spaces, house", "house", "   ", { place: "house", call: "sessions", line: PLAIN_FOLDER }],
    ["empty, own worktree", "run", "", { place: "run", call: "runs", line: WORKTREE, wait: "Write a prompt first, or pick in the house" }],
    ["spaces, own worktree", "run", "  ", { place: "run", call: "runs", line: WORKTREE, wait: "Write a prompt first, or pick in the house" }],
    ["typed, not chosen", undefined, "fix it", { place: "run", call: "runs", line: WORKTREE }],
    ["typed, house", "house", "fix it", { place: "house", call: "runs", line: "Starts a plain lead in alpha's own folder, with this prompt as its first message." }],
    ["typed, own worktree", "run", "fix it", { place: "run", call: "runs", line: WORKTREE }],
  ];
  test.each(cases)("%s", (_name, chosen, text, expected) => {
    expect(ownStart(chosen, text, "alpha")).toEqual(expected);
  });
});
