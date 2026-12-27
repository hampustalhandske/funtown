import { describe, expect, test } from "vitest";
import { OLD_PHASE_MS } from "../../server/recommended.ts";
import type { Recipe } from "../../server/recipes.ts";
import { orderRows, ownStart, startWait } from "../../web/src/recipes.ts";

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

describe("startWait", () => {
  const picked = recipe("r", { prompt: "{one} and {two}" });

  test("names the first of the recipe's blanks still in the text", () => {
    expect(startWait(picked, "x {two} y {one}", false)).toBe("Fill one first");
    expect(startWait(picked, "x {two}", false)).toBe("Fill two first");
    expect(startWait(picked, "x {two}", true)).toBe("Fill {two} in the prompt first.");
  });

  test("nothing to wait on once every blank is filled", () => {
    expect(startWait(picked, "x y", false)).toBeUndefined();
  });

  test("a blank typed into the box that the recipe does not have does not wait", () => {
    expect(startWait(picked, "x y {other}", true)).toBeUndefined();
  });

  test("an empty prompt waits", () => {
    expect(startWait(picked, "  \n", true)).toBe("Write a prompt first");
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
