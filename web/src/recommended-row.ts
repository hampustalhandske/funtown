/**
 * The recommended step's row in What next: which step it shows, its words, what its fields say of the file, what a start of
 * it tells the server, and what keeps a key from starting it and how that is said. Pure: the page's clock is passed in.
 */
import { oneLine } from "../../server/one-line.ts";
import { isBlankName, isShortValue, MAX_BLANKS, MAX_LABEL, type Next } from "../../server/plan.ts";
import type { Recipe } from "../../server/recipes.ts";
import { blankOf, blanksOf, fillPrompt, isOldPhase, matchRecipe, sameLabel } from "../../server/recommended.ts";
import type { Step } from "../../server/starts.ts";
import type { House } from "../../server/types.ts";
import { behindWords, hasStanding } from "./pane-words.ts";
import { ageWords, oldDays } from "./phase-words.ts";
import { fillInPrompt, startWait, textWaits, type TextWait } from "./recipes.ts";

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
  return behindWords(lastMerged.number, "since");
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
    .filter((name) => isBlankName(name) && isShortValue(blankOf(held, name)))
    .slice(0, MAX_BLANKS)
    .map((name) => [name, blankOf(held, name)]);
  return { row: "recommended", sent: asNamed ? "named" : asFilled ? "filled" : "edited", blanks: Object.fromEntries(blanks) };
}

/** Why no key starts the row, with what the words say of it: when the phase file was written (`old`) or the step started (ms). */
export type RowWait = { why: "starting" | "changed" | "folded" } | { why: "old" | "started"; at: number } | TextWait;

/**
 * The first reason why no key starts `row` at `now`, or undefined when one may. `starting`: a start of it is on its way, from
 * this pane or another page; `open`: whether it is the open row; `text`: the prompt it holds.
 */
export function rowWaits(row: RecommendedRow, { now, starting, open, text }: { now: number; starting: boolean; open: boolean; text: string }): RowWait | undefined {
  if (starting) return { why: "starting" };
  if (row.changed) return { why: "changed" };
  if (isOldPhase(row.next.at, now)) return { why: "old", at: row.next.at };
  if (row.started !== undefined) return { why: "started", at: row.started };
  if (!open) return { why: "folded" };
  return textWaits(row.recipe, text);
}

/** Why Enter starts nothing: the row's own reasons, or that there is no row, another row is open, or the row has not been ready for a second. */
export type EnterWait = RowWait | { why: "nothing" | "no step" | "reading" | "unreadable" | "another" | "second" } | { why: "unmatched"; label: string };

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
  if (at.starting) return { why: "starting" };
  if (!hasStanding(house)) return { why: "nothing" };
  if (!house.next) return { why: "no step" };
  if (recipes !== "read") return { why: recipes };
  if (!row) return { why: "unmatched", label: house.next.recipe };
  if (picked === "another") return { why: "another" };
  return rowWaits(row, { ...at, open: picked === "this" }) ?? (armed ? undefined : { why: "second" });
}

/** What the key line says for the reasons that need no more than their name; undefined for one that goes unsaid. */
const WAIT_WORDS: Record<Exclude<EnterWait["why"], "unmatched" | "old" | "started" | "blank">, string | undefined> = {
  starting: undefined,
  nothing: undefined,
  "no step": "There is no next step to start.",
  reading: "One moment: reading your recipes.",
  unreadable: "Your recipes couldn't be read: the note below says why.",
  another: "Enter starts only the recommended step. Click Start, or press Cmd+Enter in a field.",
  changed: "The next step has changed. Close and open this pane to see it.",
  folded: "Opened. Enter starts it a second from now.",
  empty: "Write a prompt first.",
  second: "One moment: Enter starts this a second after it shows.",
};

/**
 * What the key line says when a key starts nothing because of `wait`; undefined for a reason that goes unsaid. `open` is
 * whether the step's row is open, `edited` whether its prompt was changed by hand.
 */
export function waitWords(wait: EnterWait, { now, open, edited }: { now: number; open: boolean; edited: boolean }): string | undefined {
  switch (wait.why) {
    case "unmatched": {
      const label = oneLine(wait.label, MAX_LABEL);
      return `No step is picked: ${label ? `"${label}" isn't in your recipes file` : "the next step's label has no visible characters"}.`;
    }
    case "old":
      return `This step is from a phase file ${oldDays(wait.at, now)} days old. ${open ? "Click Start to start it." : "Press 1 to open it."}`;
    case "started":
      return `You started this step ${ageWords(wait.at, now)}. ${open ? "Click Start to start it again." : "Press 1 to open it."}`;
    case "blank":
      return edited ? fillInPrompt(wait.name) : `Fill ${wait.name} first. The keyboard goes to that field.`;
    default:
      return WAIT_WORDS[wait.why];
  }
}

/** The words beside the open row's Start, whose prompt is `text`, `edited` by hand or not: what Start waits on, and whether Enter or only a click starts it. */
export function besideStart(row: RecommendedRow, { text, edited, now }: { text: string; edited: boolean; now: number }): string {
  const words = startWait(row.recipe, text, edited);
  const wait = rowWaits(row, { now, starting: false, open: true, text });
  // Whatever keeps a key from starting it, but for its prompt, leaves it to a click.
  if (wait && wait.why !== "blank" && wait.why !== "empty") return words ?? "Click Start to start it";
  if (words === undefined) return "Enter starts it";
  return wait?.why === "blank" && !edited ? `${words}, then Enter starts it` : words;
}
