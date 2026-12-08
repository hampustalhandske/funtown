import type { House } from "../../server/types.ts";
import { isOldPhase } from "./phase-words.ts";

/** One recipe as `GET /recipes` gives it. */
export type Recipe = {
  label: string;
  prompt: string;
  /** Where it starts; absent means "run" (its own worktree). */
  where?: "house" | "run";
  /** Phase names it fits. */
  phases?: string[];
  /** The agents it says it sends, shown as written. */
  sends?: string[];
};

/** One row of the What next pane: a recipe (`fits` its house's phase now) or the user's own prompt. */
export type Row = { kind: "recipe"; recipe: Recipe; fits: boolean } | { kind: "own" };

/** The label of the own-prompt row. */
export const OWN_LABEL = "Your own prompt";

/** The house's phase file as the page has it: its phase name and when it was written (ms). */
type PhaseNow = Pick<NonNullable<House["phase"]>, "phase" | "at">;

/** A blank: `{name}` of lowercase letters, digits and hyphens, starting with a letter. */
const BLANK = /\{([a-z][a-z0-9-]*)\}/g;

/** The name `{house}` is filled with the house's folder and has no field. */
const HOUSE = "house";

/** The rows in the order the pane shows them: fitting recipes, the other recipes (both in file order), then the own prompt. A recipe fits when its `phases` holds the phase's name without case and the phase file isn't old at `now` (ms). */
export function orderRows(recipes: Recipe[], phase: PhaseNow | undefined, now: number): Row[] {
  const name = phase && !isOldPhase(phase.at, now) ? phase.phase.toLowerCase() : undefined;
  const rows = recipes.map((recipe): Row => ({ kind: "recipe", recipe, fits: name !== undefined && (recipe.phases ?? []).some((p) => p.toLowerCase() === name) }));
  return [...rows.filter((r) => r.kind === "recipe" && r.fits), ...rows.filter((r) => r.kind === "recipe" && !r.fits), { kind: "own" }];
}

/** The fields of a prompt: each blank's name once, in order of first use, `{house}` left out. */
export const blanksOf = (prompt: string): string[] => [...new Set([...prompt.matchAll(BLANK)].map((m) => m[1]))].filter((name) => name !== HOUSE);

/** `prompt` with each blank replaced, in one pass, by its value in `values` (`{house}` by `house`); a blank with no or an empty value stays, and a value holding a blank is not filled again. */
export const fillPrompt = (prompt: string, values: Record<string, string>, house: string): string =>
  prompt.replace(BLANK, (blank, name: string) => {
    if (name === HOUSE) return house;
    return Object.hasOwn(values, name) && values[name] !== "" ? values[name] : blank;
  });

/** What Start waits on, as the words for the user, or undefined when it can start: an empty prompt, else the first of the recipe's blanks still in `text` ("Fill <name> first"); the own prompt waits on nothing but emptiness. */
export function startWait(row: Row, text: string): string | undefined {
  if (text.trim() === "") return "Write a prompt first";
  if (row.kind === "own") return undefined;
  const open = blanksOf(row.recipe.prompt).find((name) => text.includes(`{${name}}`));
  return open === undefined ? undefined : `Fill ${open} first`;
}
