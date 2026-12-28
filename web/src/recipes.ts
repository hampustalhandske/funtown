import { blanksOf, isOldPhase } from "../../server/recommended.ts";
import type { Recipe } from "../../server/recipes.ts";
import type { House } from "../../server/types.ts";

/** One row of the What next pane: a recipe (`fits` its house's phase now) or the user's own prompt. */
export type Row = { kind: "recipe"; recipe: Recipe; fits: boolean } | { kind: "own" };

/** The label of the own-prompt row. */
export const OWN_LABEL = "Your own prompt";

/** The house's phase file as the page has it: its phase name and when it was written (ms). */
type PhaseNow = Pick<NonNullable<House["phase"]>, "phase" | "at">;

/** The rows in the order the pane shows them: fitting recipes, the other recipes (both in file order), then the own prompt. A recipe fits when its `phases` holds the phase's name without case and the phase file isn't old at `now` (ms). */
export function orderRows(recipes: Recipe[], phase: PhaseNow | undefined, now: number): Row[] {
  const name = phase && !isOldPhase(phase.at, now) ? phase.phase.toLowerCase() : undefined;
  const rows = recipes.map((recipe): Row => ({ kind: "recipe", recipe, fits: name !== undefined && (recipe.phases ?? []).some((p) => p.toLowerCase() === name) }));
  return [...rows.filter((r) => r.kind === "recipe" && r.fits), ...rows.filter((r) => r.kind === "recipe" && !r.fits), { kind: "own" }];
}

/** Where a start lands: in the house's own folder, or in a run's own worktree. */
export type Place = "house" | "run";

/** What the own row's Start does now: the `place` it starts in, the `call` it makes (`/sessions` for a plain lead, else `/runs`), the `line` that says so, and the `wait` that stops it, when there is one. */
export type OwnStart = { place: Place; call: "sessions" | "runs"; line: string; wait?: string };

/** What the pane says of a start in its own worktree. */
export const RUN_LINE = "Starts a run in its own worktree.";

/** What the own row does, by the place the user `chosen` (none until a click) and the prompt `text`: until a place is chosen it follows the prompt, empty is the house and anything typed a run; a prompt of spaces is empty. `project` is the house's name for the line. */
export function ownStart(chosen: Place | undefined, text: string, project: string): OwnStart {
  const empty = text.trim() === "";
  const place = chosen ?? (empty ? "house" : "run");
  const folder = `Starts a plain lead in ${project}'s own folder`;
  if (place === "run") {
    return { place, call: "runs", line: RUN_LINE, ...(empty && { wait: "Write a prompt first, or pick in the house" }) };
  }
  if (!empty) return { place, call: "runs", line: `${folder}, with this prompt as its first message.` };
  const line = chosen === undefined ? `${folder}. With a prompt it starts a run in its own worktree, unless you pick where.` : `${folder}.`;
  return { place, call: "sessions", line };
}

/** Why a prompt can't be sent as it is: it is empty, or the blank `name` of its recipe is left in it. */
export type TextWait = { why: "empty" } | { why: "blank"; name: string };

/** What the prompt `text` of `recipe` waits on, or undefined when it can be sent: an empty prompt, else the first of the recipe's blanks still in it. */
export function textWaits(recipe: Recipe, text: string): TextWait | undefined {
  if (text.trim() === "") return { why: "empty" };
  const name = blanksOf(recipe.prompt).find((blank) => text.includes(`{${blank}}`));
  return name === undefined ? undefined : { why: "blank", name };
}

/** What is said of the blank `name` left in a prompt edited by hand, whose fields are off: beside Start and in the key line. */
export const fillInPrompt = (name: string): string => `Fill {${name}} in the prompt first.`;

/** What a recipe's Start waits on (`textWaits`), as the words for the user, or undefined when it can start; `edited` is whether the prompt was changed by hand. */
export function startWait(recipe: Recipe, text: string, edited: boolean): string | undefined {
  const wait = textWaits(recipe, text);
  if (!wait) return undefined;
  if (wait.why === "empty") return "Write a prompt first";
  return edited ? fillInPrompt(wait.name) : `Fill ${wait.name} first`;
}
