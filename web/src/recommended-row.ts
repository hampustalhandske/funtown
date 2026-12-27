/**
 * The recommended step's row in What next: which step it shows, its words, what its fields say of the file, what a start of
 * it tells the server, and what keeps a key from starting it and how that is said. Pure: the page's clock is passed in.
 */
import { oneLine } from "../../server/one-line.ts";
import { isShortValue, MAX_LABEL, type Next } from "../../server/plan.ts";
import type { Recipe } from "../../server/recipes.ts";
import { blankOf, blanksOf, fillPrompt, isOldPhase, matchRecipe, sameLabel } from "../../server/recommended.ts";
import type { Step } from "../../server/starts.ts";
import type { House } from "../../server/types.ts";
import { stands } from "./pane-words.ts";
import { ageWords, oldDays } from "./phase-words.ts";
import { blankLeft, startWait } from "./recipes.ts";

/**
 * The row: the step it shows, its recipe and when it was last started (ms, none when it is ready). `open` is whether it is
 * open as long as the user has picked no row. `changed` is set on a row held while the phase file names another step, or none
 * ("gone"); the rest is then as it was when the file last named this one.
 */
export type RecommendedRow = { next: Next; recipe: Recipe; started?: number; open: boolean; changed?: "another" | "gone" };

/** Whether `a` and `b` are the same step to a row of `prompt`: the label, and each blank's value or refusal. A blank the prompt lacks, the reason and the file's time don't count. */
const sameNext = (a: Next, b: Next, prompt: string): boolean =>
  sameLabel(a.recipe, b.recipe) &&
  blanksOf(prompt).every((name) => blankOf(a.blanks ?? {}, name) === blankOf(b.blanks ?? {}, name) && Boolean(a.refused?.includes(name)) === Boolean(b.refused?.includes(name)));

/**
 * The row after `before` (undefined with none), for the `house` and the `recipes` the pane has read, at `now` (ms). Until the
 * pane is `touched` it is the house's next step as it is now: a new one arrives open, unless its file is fresh and it was
 * started, and one that turns ready opens. Once touched, a row stays, and one that first comes arrives folded.
 */
export function followStep(before: RecommendedRow | undefined, house: House, recipes: Recipe[], touched: boolean, now: number): RecommendedRow | undefined {
  const { next, recommended } = house;
  const same = before && next && sameNext(before.next, next, before.recipe.prompt);
  if (touched && before && !same) return { ...before, changed: next ? "another" : "gone" };
  const recipe = touched && before ? before.recipe : next && matchRecipe(recipes, next.recipe);
  if (!next || !recipe) return undefined;
  // With no `recommended` the server has not matched the step yet: it says nothing of a start.
  const started = recommended || !same ? recommended?.started : before.started;
  const arrivesOpen = started === undefined || isOldPhase(next.at, now);
  const turnsReady = before?.started !== undefined && started === undefined;
  const open = touched ? Boolean(before?.open) : same ? before.open || turnsReady : arrivesOpen;
  return { next, recipe, started, open };
}

/** The row's tag, and what stands after it on an old step that was started. */
export function tagWords({ next, started }: RecommendedRow, now: number): { tag: string; also?: string } {
  const start = started === undefined ? undefined : `started ${ageWords(started, now)}`;
  if (isOldPhase(next.at, now)) return { tag: `last known, ${oldDays(next.at, now)} days old`, also: start };
  return { tag: start ?? "next step" };
}

/** What a started row says when a PR merged since the start and the phase file is older than the merge; undefined otherwise. */
export function mergedWords({ next, started, changed }: RecommendedRow, lastMerged: House["lastMerged"]): string | undefined {
  if (changed || started === undefined || !lastMerged || lastMerged.at <= started || next.at > lastMerged.at) return undefined;
  return `#${lastMerged.number} merged since, and the phase file hasn't caught up. It moves when a session starts here or main is pulled.`;
}

/** What a held row says of the phase file. */
export const changedWords = (changed: NonNullable<RecommendedRow["changed"]>): string =>
  changed === "another" ? "The phase file now names another next step. Close and open this pane to see it." : "The phase file no longer names this step.";

/** What stands under Recommended when the next step's `label` matches no recipe of `file`. */
export function unmatchedWords(label: string, file: string): string {
  const shown = oneLine(label, MAX_LABEL);
  return `The next step names ${shown ? `"${shown}", which isn't in ${file}` : "a recipe by a label with no visible characters"}. Nothing is picked.`;
}

/** How the field of the blank `name` holding `value` looks, and why: `filled` by the file, or `left` to the user; undefined for one the user typed or cleared. */
export function fieldMark(next: Next, name: string, value: string): { look: "filled" | "left"; words: string } | undefined {
  const given = blankOf(next.blanks ?? {}, name);
  if (value !== given) return undefined;
  if (given !== "") return { look: "filled", words: "from the next step" };
  return { look: "left", words: next.refused?.includes(name) ? "left for you: its value wasn't one short word" : "left for you: the next step doesn't give it" };
}

/** The most blanks, and characters of a blank's name, the server takes in a `step`. */
const MAX_BLANKS = 8;
const MAX_BLANK_NAME = 64;

/**
 * The `step` a start of the row posts: `values` is what its fields hold, `text` the prompt sent, `house` the house's folder.
 * `sent` goes by the text alone. The blanks are the fields' short values, those the file named or refused first; a prompt sent
 * as named was filled with the file's own values, whatever the fields hold.
 */
export function stepSent(recipe: Recipe, next: Next, values: Record<string, string>, text: string, house: string): Step {
  const given = next.blanks ?? {};
  const names = blanksOf(recipe.prompt);
  const asNamed = text === fillPrompt(recipe.prompt, given, house);
  const asFilled = text === fillPrompt(recipe.prompt, values, house) && names.every((name) => ["", blankOf(values, name)].includes(blankOf(given, name)));
  const held = asNamed ? given : values;
  const ofFile = (name: string) => blankOf(given, name) !== "" || Boolean(next.refused?.includes(name));
  const blanks = [...names.filter(ofFile), ...names.filter((name) => !ofFile(name))]
    .filter((name) => name.length <= MAX_BLANK_NAME && isShortValue(blankOf(held, name)))
    .slice(0, MAX_BLANKS)
    .map((name) => [name, blankOf(held, name)]);
  return { row: "recommended", sent: asNamed ? "named" : asFilled ? "filled" : "edited", blanks: Object.fromEntries(blanks) };
}

/** Why a prompt can't be sent as it is: it is empty, or a blank of its recipe is left in it. */
export const textWaits = (recipe: Recipe, text: string): "empty" | "blank" | undefined =>
  text.trim() === "" ? "empty" : blankLeft(recipe, text) === undefined ? undefined : "blank";

/** Why no key starts the row. */
export type RowWait = "starting" | "changed" | "old" | "started" | "folded" | "blank" | "empty";

/**
 * The first reason why no key starts `row` at `now`, or undefined when one may. `starting`: a start of it is on its way, from
 * this pane or another page; `open`: whether it is the open row; `text`: the prompt it holds.
 */
export function rowWaits(row: RecommendedRow, { now, starting, open, text }: { now: number; starting: boolean; open: boolean; text: string }): RowWait | undefined {
  if (starting) return "starting";
  if (row.changed) return "changed";
  if (isOldPhase(row.next.at, now)) return "old";
  if (row.started !== undefined) return "started";
  if (!open) return "folded";
  return textWaits(row.recipe, text);
}

/** Why Enter starts nothing: the row's own reasons, or that there is no row, another row is open, or the row has not been ready for a second. */
export type EnterWait = RowWait | "nothing" | "no step" | "reading" | "unreadable" | "unmatched" | "another" | "second";

/** What the pane knows of the recipes file: not read yet, read, or read in vain. */
export type RecipesRead = "reading" | "read" | "unreadable";

/**
 * The first reason why Enter does not start the recommended `row` (undefined with none) of `house`, or undefined when it does.
 * `picked`: the open row; `text`: the prompt the open row holds; `armed`: whether the row has been ready for the arm rule's second.
 */
export function enterWaits(
  row: RecommendedRow | undefined,
  { house, recipes, picked, armed, ...at }: { house: House; recipes: RecipesRead; now: number; starting: boolean; picked: "this" | "another" | "none"; text: string; armed: boolean },
): EnterWait | undefined {
  if (at.starting) return "starting";
  if (!stands(house)) return "nothing";
  if (!house.next) return "no step";
  if (recipes !== "read") return recipes;
  if (!row) return "unmatched";
  if (picked === "another") return "another";
  return rowWaits(row, { ...at, open: picked === "this" }) ?? (armed ? undefined : "second");
}

/**
 * What the key line says when a key starts nothing because of `why`; undefined for a reason that goes unsaid. `next` and `started`
 * are the step's, `open` whether its row is open, `blank` the first blank left in the prompt and `edited` whether that was changed by hand.
 */
export function waitWords(why: EnterWait, { now, next, started, open, blank, edited }: { now: number; next?: Next; started?: number; open: boolean; blank?: string; edited: boolean }): string | undefined {
  switch (why) {
    case "starting":
    case "nothing":
      return undefined;
    case "no step":
      return "There is no next step to start.";
    case "reading":
      return "One moment: reading your recipes.";
    case "unreadable":
      return "Your recipes couldn't be read: the note below says why.";
    case "unmatched":
      return `No step is picked: "${oneLine(next?.recipe ?? "", MAX_LABEL)}" isn't in your recipes file.`;
    case "another":
      return "Enter starts only the recommended step. Click Start, or press Cmd+Enter in a field.";
    case "changed":
      return "The next step has changed. Close and open this pane to see it.";
    case "old":
      return `This step is from a phase file ${oldDays(next?.at ?? now, now)} days old. ${open ? "Click Start to start it." : "Press 1 to open it."}`;
    case "started":
      return `You started this step ${ageWords(started ?? now, now)}. ${open ? "Click Start to start it again." : "Press 1 to open it."}`;
    case "folded":
      return "Opened. Enter starts it a second from now.";
    case "blank":
      return edited ? `Fill {${blank}} in the prompt first.` : `Fill ${blank} first. The keyboard goes to that field.`;
    case "empty":
      return "Write a prompt first.";
    case "second":
      return "One moment: Enter starts this a second after it shows.";
  }
}

/** The words beside the open row's Start: what Start waits on, and whether Enter or only a click starts it. */
export function besideStart(row: RecommendedRow, text: string, now: number): string {
  const wait = startWait(row.recipe, text);
  const byClick = row.changed || row.started !== undefined || isOldPhase(row.next.at, now);
  if (byClick) return wait ?? "Click Start to start it";
  if (wait === undefined) return "Enter starts it";
  return textWaits(row.recipe, text) === "blank" ? `${wait}, then Enter starts it` : wait;
}
