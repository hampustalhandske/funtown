/**
 * The rules of the recommended step that the server and the page both follow: a recipe's blanks, the prompt fill, the
 * recipe match, the same step, whether the plan moved, whether a step is started and how old a phase file is. Pure: no clock, no files, no Node imports, because the page bundles it.
 */

import { BLANK_NAME, type Next, type Plan, type SpecState } from "./plan.ts";
import type { Recipe } from "./recipes.ts";

/** One day in ms. */
export const DAY_MS = 86_400_000;

/** How long ago a phase file may have been written, in ms, before it is old (over this is old). */
export const OLD_PHASE_MS = 3 * DAY_MS;

/** True when a phase file written at `at` (ms) is over `OLD_PHASE_MS` before `now`, the caller's clock. */
export const isOldPhase = (at: number, now: number): boolean => now - at > OLD_PHASE_MS;

/** A blank: `{name}`. */
const BLANK = new RegExp(`\\{(${BLANK_NAME})\\}`, "g");

/** The name `{house}` is filled with the house's folder and has no field. */
const HOUSE = "house";

/** What `values` holds for the blank `name`, read by its own keys ("constructor" is a blank name too); "" when it holds nothing. */
export const blankOf = (values: Record<string, string>, name: string): string => (Object.hasOwn(values, name) ? values[name] : "");

/** The fields of a prompt: each blank's name once, in order of first use, `{house}` left out. */
export const blanksOf = (prompt: string): string[] => [...new Set([...prompt.matchAll(BLANK)].map((m) => m[1]))].filter((name) => name !== HOUSE);

/** `prompt` with each blank replaced, in one pass, by its value in `values` (`{house}` by `house`); a blank with no or an empty value stays, and a value holding a blank is not filled again. */
export const fillPrompt = (prompt: string, values: Record<string, string>, house: string): string =>
  prompt.replace(BLANK, (blank, name: string) => (name === HOUSE ? house : blankOf(values, name) || blank));

/** A label as it is compared: NFC, each run of white space one space, trimmed. Case counts. */
const labelKey = (label: string): string => label.normalize("NFC").replace(/\s+/gu, " ").trim();

/** Whether two labels name the same recipe. */
export const sameLabel = (a: string, b: string): boolean => labelKey(a) === labelKey(b);

/** The first recipe whose label is the same as `label`, or undefined. */
export function matchRecipe(recipes: Recipe[], label: string): Recipe | undefined {
  return recipes.find((r) => sameLabel(r.label, label));
}

/** What a start of the recommended step keeps of the step: the recipe's label, the values the next step gave then (`named`) and the ones the start was sent with (`blanks`). */
export type StartedStep = { recipe: string; named?: Record<string, string>; blanks?: Record<string, string> };

/**
 * Whether `next` is the step `start` started, `prompt` being the recipe's: the labels match, and every blank of the
 * prompt that `next` gives a value has the value the file named at the start or, where it named none, the one sent.
 */
export function sameStep(start: StartedStep, next: Next, prompt: string): boolean {
  if (!sameLabel(start.recipe, next.recipe)) return false;
  return blanksOf(prompt).every((name) => {
    const now = blankOf(next.blanks ?? {}, name);
    return now === "" || now === (blankOf(start.named ?? {}, name) || blankOf(start.blanks ?? {}, name));
  });
}

/** A plan as the starts log keeps it: its name, and each spec's key (its slug, else its name cut at 64 characters) and state. */
export type PlanPicture = { name: string; specs: [key: string, state: SpecState | null][] };

/** The picture of `plan`, or undefined with none. */
export const picture = (plan: Plan | undefined): PlanPicture | undefined =>
  plan && { name: plan.name, specs: plan.specs.map((s) => [s.slug ?? Array.from(s.name).slice(0, 64).join(""), s.state ?? null]) };

/** The house as it stands now, by what the State carries of it. */
export type HouseNow = { next?: Next; plan?: Plan; lastMerged?: { at: number } };

/** Each spec's state by its key; of two specs with one key the first counts. */
const statesOf = (picture: PlanPicture) => new Map([...picture.specs].reverse());

/**
 * Whether the plan moved since the start made at `start.at` (ms) with the plan `start.plan`: a PR merged after it and
 * the next step's file was written after the merge, or the house has a plan now that is new, has another name, or gives
 * a spec both have another state. A spec added, removed or renamed, and a plan gone, move nothing.
 */
export function planMoved(start: { at: number; plan?: PlanPicture }, { next, plan, lastMerged }: HouseNow): boolean {
  if (next && lastMerged && lastMerged.at > start.at && next.at > lastMerged.at) return true;
  const now = picture(plan);
  if (!now) return false;
  if (!start.plan || start.plan.name !== now.name) return true;
  const then = statesOf(start.plan);
  return [...statesOf(now)].some(([key, state]) => then.has(key) && then.get(key) !== state);
}

/**
 * One start of the recommended row as it is kept: when it was made (ms), its session's short id (none for a start that
 * may only have happened), the step and plan of then, the start line's `offer`, and `over` once the plan was seen to move.
 */
export type Start = StartedStep & { at: number; shortId?: string; plan?: PlanPicture; offer?: "ready" | "started" | "old" | "changed"; over?: boolean };

/**
 * When the house's next step was last started (ms), or undefined when it is ready. `starts` are the recommended row's
 * starts in this house, in any order, `prompt` the matched recipe's, `atWork` the short ids of the sessions still at
 * work. A start counts when it was the same step and either the plan hasn't moved since or its session is at work;
 * one whose `offer` is "changed" never does.
 */
export function startedAt(starts: readonly Start[], prompt: string, house: HouseNow, atWork: ReadonlySet<string>): number | undefined {
  const { next } = house;
  if (!next) return undefined;
  const times = starts
    .filter((start) => start.offer !== "changed" && sameStep(start, next, prompt))
    .filter((start) => !(start.over || planMoved(start, house)) || (start.shortId !== undefined && atWork.has(start.shortId)))
    .map((start) => start.at);
  return times.length === 0 ? undefined : Math.max(...times);
}
