import type { Recipe } from "../../server/recipes.ts";
import type { House } from "../../server/types.ts";
import { isOldPhase } from "./phase-words.ts";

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

/** Where a start lands: in the house's own folder, or in a run's own worktree. */
export type Place = "house" | "run";

/** What the own row's Start does now: the `place` it starts in, the `call` it makes (`/sessions` for a plain lead, else `/runs`), the `line` that says so, and the `wait` that stops it, when there is one. */
export type OwnStart = { place: Place; call: "sessions" | "runs"; line: string; wait?: string };

/** What the own row does, by the place the user `chosen` (none until a click) and the prompt `text`: until a place is chosen it follows the prompt, empty is the house and anything typed a run; a prompt of spaces is empty. `project` is the house's name for the line. */
export function ownStart(chosen: Place | undefined, text: string, project: string): OwnStart {
  const empty = text.trim() === "";
  const place = chosen ?? (empty ? "house" : "run");
  const folder = `Starts a plain lead in ${project}'s own folder`;
  if (place === "run") {
    return { place, call: "runs", line: "Starts a run in its own worktree.", ...(empty && { wait: "Write a prompt first, or pick in the house" }) };
  }
  if (!empty) return { place, call: "runs", line: `${folder}, with this prompt as its first message.` };
  const line = chosen === undefined ? `${folder}. With a prompt it starts a run in its own worktree, unless you pick where.` : `${folder}.`;
  return { place, call: "sessions", line };
}

/** What Start waits on, as the words for the user, or undefined when it can start: the own row waits only for a prompt in its own worktree (`chosen` is its place, as in `ownStart`); a recipe waits on an empty prompt, else on the first of its blanks still in `text` ("Fill <name> first"). */
export function startWait(row: Row, text: string, chosen?: Place): string | undefined {
  if (row.kind === "own") return ownStart(chosen, text, "").wait;
  if (text.trim() === "") return "Write a prompt first";
  const open = blanksOf(row.recipe.prompt).find((name) => text.includes(`{${name}}`));
  return open === undefined ? undefined : `Fill ${open} first`;
}
