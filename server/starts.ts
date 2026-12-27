/** The starts log: one JSON line per start made from the page. */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { LogError } from "./errors.ts";
import { readIfExists, writeAtomic } from "./files.ts";
import { isObject } from "./json.ts";
import { BLANK_NAME, isShortValue, type Next, type Plan } from "./plan.ts";
import type { Recipe } from "./recipes.ts";
import { blankOf, blanksOf, DAY_MS, isOldPhase, matchRecipe, picture, sameLabel, type PlanPicture, type Start } from "./recommended.ts";
import type { Model } from "./types.ts";

/** The row a start came from: the recommended step's, another recipe's, "Your own prompt", or New session. */
export type StartRow = "recommended" | "other" | "own" | "new";
/** How the recommended row's prompt was sent: as the file named the step, with blanks it left typed in, or changed. */
export type Sent = "named" | "filled" | "edited";
/** What a page says of a start, in the `step` field of `/runs` and `/sessions`. */
export type Step = { row: StartRow; sent?: Sent; blanks?: Record<string, string> };

const ROWS: readonly unknown[] = ["recommended", "other", "own", "new"] satisfies StartRow[];
const SENT: readonly unknown[] = ["named", "filled", "edited"] satisfies Sent[];
/** The most blanks, and characters of a blank's name, a `step` may carry. */
const MAX_BLANKS = 8;
const MAX_BLANK_NAME = 64;
const WHOLE_BLANK_NAME = new RegExp(`^${BLANK_NAME}$`);

/** Whether `blanks` is a plain object of at most 8 blank names (never `house`), each with a short value. */
const blanksOk = (blanks: unknown): boolean =>
  isObject(blanks) &&
  Object.keys(blanks).length <= MAX_BLANKS &&
  Object.entries(blanks).every(([name, value]) => name !== "house" && name.length <= MAX_BLANK_NAME && WHOLE_BLANK_NAME.test(name) && isShortValue(value));

/**
 * The `step` of a start's body as sent to `route`, with its unknown fields left out: undefined when there is none, null
 * when it breaks a rule. `recipe` is the body's own: a recipe row names one, "Your own prompt" none.
 */
export function readStep(raw: unknown, route: "/runs" | "/sessions", recipe: unknown): Step | undefined | null {
  if (raw === undefined) return undefined;
  if (!isObject(raw) || !ROWS.includes(raw.row)) return null;
  const { row, sent, blanks } = raw as Step;
  const ofRecipe = row === "recommended" || row === "other";
  if (ofRecipe ? route === "/sessions" || recipe === undefined : (row === "own" && recipe !== undefined) || (row === "new" && route === "/runs")) return null;
  if (row !== "recommended") return sent === undefined && blanks === undefined ? { row } : null;
  if (!SENT.includes(sent) || (blanks !== undefined && !blanksOk(blanks))) return null;
  return { row, sent, blanks };
}

/** The line of one start: `at` when its request came (ms), `cwd` the house's folder, `shortId` the new session's. */
export type StartLine = {
  kind: "start";
  at: number;
  cwd: string;
  shortId: string;
  row?: StartRow;
  recipe?: string;
  sent?: Sent;
  blanks?: Record<string, string>;
  offer?: Start["offer"];
  named?: Record<string, string>;
  model?: Model;
  agentsModel?: Model;
  plan?: PlanPicture;
};

/**
 * What a start's line takes from the house's files as they stand when its request comes, at `at` (ms): `next` and `plan`
 * of the phase file, `recipes` of the recipes file. `offer` is what the next step was then, absent when it matched no
 * recipe. A recommended row's line also has `named`, the values the step gave for its prompt's blanks, and `plan`; its
 * `offer` is "changed" when the row showed a step the file no longer names: no match, another label in `recipe`, or,
 * unless the prompt was edited, a value of the file's that the row didn't have.
 */
export function offered(at: number, { next, plan }: { next?: Next; plan?: Plan }, recipes: Recipe[], step: Step | undefined, recipe: unknown): Pick<StartLine, "offer" | "named" | "plan"> {
  const recommended = step?.row === "recommended";
  const match = next && matchRecipe(recipes, next.recipe);
  if (!next || !match) return recommended ? { offer: "changed", plan: picture(plan) } : {};
  const offer = isOldPhase(next.at, at) ? "old" : "ready";
  if (!recommended) return { offer };
  const named = Object.fromEntries(blanksOf(match.prompt).map((name) => [name, blankOf(next.blanks ?? {}, name)]).filter(([, value]) => value !== ""));
  const changed =
    !sameLabel(String(recipe), next.recipe) || (step.sent !== "edited" && Object.entries(named).some(([name, value]) => blankOf(step.blanks ?? {}, name) !== value));
  return { offer: changed ? "changed" : offer, named, plan: picture(plan) };
}

export type StartsLog = {
  /** Adds one line. A failed write is logged once until a write succeeds, and changes nothing else. */
  append(line: StartLine): void;
};

/** How long a line is kept. */
const KEEP_MS = 90 * DAY_MS;

/** True for a line of the log that is older than it is kept; false for any line that isn't understood. */
function expired(text: string): boolean {
  let line: unknown;
  try {
    line = JSON.parse(text);
  } catch {
    return false;
  }
  return isObject(line) && (line.kind === "start" || line.kind === "over") && typeof line.at === "number" && Date.now() - line.at > KEEP_MS;
}

/**
 * The starts log at `path`. Opening it drops the lines older than 90 days and keeps every other line as it is, also one
 * that can't be read, which may be another version's. Failures go to `logError`.
 */
export function openStarts(path: string, logError: LogError): StartsLog {
  try {
    const lines = readIfExists(path)?.split("\n") ?? [];
    const kept = lines.filter((line) => !expired(line));
    if (kept.length < lines.length) writeAtomic(path, kept.join("\n"));
  } catch (err) {
    logError("starts", err, path);
  }
  let failing = false;
  return {
    append(line) {
      try {
        mkdirSync(dirname(path), { recursive: true });
        appendFileSync(path, `${JSON.stringify(line)}\n`);
        failing = false;
      } catch (err) {
        if (!failing) logError("starts", err, path);
        failing = true;
      }
    },
  };
}
