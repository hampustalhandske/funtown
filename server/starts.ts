/** The starts log: one JSON line per start made from the page. */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { LogError } from "./errors.ts";
import { readIfExists, writeAtomic } from "./files.ts";
import { isObject } from "./json.ts";
import { BLANK_NAME, isShortValue } from "./plan.ts";
import type { Recipe } from "./recipes.ts";
import { blankOf, blanksOf, DAY_MS, isOldPhase, matchRecipe, picture, sameLabel, startedAt, type HouseNow, type PlanPicture, type Start } from "./recommended.ts";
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

/** What the server knows of a house's recommended step when a start is asked for: whether one waits for `claude` (`starting`), those made (`starts`) and the sessions still at work (`working`). */
export type StartsSoFar = { starting: boolean; starts: readonly Start[]; working: ReadonlySet<string> };

/**
 * What a start's line takes from the house's files as they stand when its request comes, at `at` (ms): `house` has what the
 * phase file names, `recipes` what the recipes file holds. `offer` is what the next step was then, by the starts `soFar`,
 * absent when it matched no recipe. A recommended row's line also has `named`, the values the step gave for its prompt's
 * blanks, and `plan`; its `offer` is "changed" when the row showed a step the file no longer names: no match, another
 * label in `recipe`, or, unless the prompt was edited, a value of the file's that the row didn't have, or, when it was sent
 * as named, a value of the row's that the file no longer gives.
 */
export function offered(at: number, house: HouseNow, recipes: Recipe[], step: Step | undefined, recipe: unknown, soFar: StartsSoFar): Pick<StartLine, "offer" | "named" | "plan"> {
  const { next, plan } = house;
  const recommended = step?.row === "recommended";
  const match = next && matchRecipe(recipes, next.recipe);
  if (!next || !match) return recommended ? { offer: "changed", plan: picture(plan) } : {};
  const started = () => soFar.starting || startedAt(soFar.starts, match.prompt, house, soFar.working) !== undefined;
  const offer = isOldPhase(next.at, at) ? "old" : started() ? "started" : "ready";
  if (!recommended) return { offer };
  const values = next.blanks ?? {};
  const sent = step.blanks ?? {};
  const named = Object.fromEntries(blanksOf(match.prompt).map((name) => [name, blankOf(values, name)]).filter(([, value]) => value !== ""));
  const changed =
    !sameLabel(String(recipe), next.recipe) ||
    (step.sent !== "edited" && Object.entries(named).some(([name, value]) => blankOf(sent, name) !== value)) ||
    (step.sent === "named" && Object.keys(sent).some((name) => blankOf(values, name) === ""));
  return { offer: changed ? "changed" : offer, named, plan: picture(plan) };
}

/** The starts log, and the recommended row's starts it knows of. */
export type StartsLog = {
  /** Adds the line of a start. A failed write is logged once until a write succeeds; the start is known all the same. */
  append(line: StartLine): void;
  /** Keeps, in memory alone, a start of the recommended row that `claude` may have made although it gave no session. */
  mayHaveStarted(line: Omit<StartLine, "shortId">): void;
  /** The recommended row's starts in the house at `cwd` that may count as started, in the order made. */
  startsIn(cwd: string): readonly Start[];
  /** Marks a start of `startsIn` over for good, and adds its line when it has a session. */
  over(start: Start): void;
};

/** How long a line is kept. */
const KEEP_MS = 90 * DAY_MS;

/** The JSON object in one line of the log, or undefined when it holds none. */
function readLine(text: string): Record<string, unknown> | undefined {
  try {
    const line: unknown = JSON.parse(text);
    return isObject(line) ? line : undefined;
  } catch {
    return undefined;
  }
}

/** True for a line of the log that is older than it is kept; false for any line that isn't understood. */
const expired = (line: Record<string, unknown> | undefined): boolean =>
  (line?.kind === "start" || line?.kind === "over") && typeof line.at === "number" && Date.now() - line.at > KEEP_MS;

/** Whether a line read back is a start with the fields the started rule reads, in the shapes it reads them. */
const isStart = (line: Record<string, unknown>): line is StartLine =>
  line.kind === "start" && typeof line.at === "number" && typeof line.cwd === "string" && typeof line.shortId === "string" &&
  (line.recipe === undefined || typeof line.recipe === "string") &&
  (line.plan === undefined || (isObject(line.plan) && Array.isArray(line.plan.specs) && line.plan.specs.every(Array.isArray)));

/**
 * The starts log at `path`; with none, the starts are only kept in memory. Opening it reads the starts back, drops the
 * lines older than 90 days and keeps every other line as it is, also one that can't be read, which may be another
 * version's. Failures go to `logError`.
 */
export function openStarts(path: string | undefined, logError: LogError): StartsLog {
  // house folder -> the recommended row's starts there; one that is "changed" never counts, so it is left out
  const starts = new Map<string, Start[]>();
  const remember = (line: Omit<StartLine, "shortId"> & { shortId?: string }) => {
    if (line.row !== "recommended" || line.recipe === undefined || line.offer === "changed") return;
    starts.set(line.cwd, [...(starts.get(line.cwd) ?? []), { ...line, recipe: line.recipe }]);
  };
  try {
    const lines = (path && readIfExists(path)?.split("\n")) || [];
    const kept = lines.filter((text) => {
      const line = readLine(text);
      if (expired(line)) return false;
      if (line && isStart(line)) remember(line);
      if (line?.kind === "over") for (const start of [...starts.values()].flat()) if (start.shortId === line.shortId) start.over = true;
      return true;
    });
    if (path && kept.length < lines.length) writeAtomic(path, kept.join("\n"));
  } catch (err) {
    logError("starts", err, path);
  }
  let failing = false;
  const write = (line: object) => {
    if (!path) return;
    try {
      mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, `${JSON.stringify(line)}\n`);
      failing = false;
    } catch (err) {
      if (!failing) logError("starts", err, path);
      failing = true;
    }
  };
  return {
    append(line) {
      remember(line);
      write(line);
    },
    mayHaveStarted: remember,
    startsIn: (cwd) => starts.get(cwd) ?? [],
    over(start) {
      start.over = true;
      if (start.shortId !== undefined) write({ kind: "over", at: Date.now(), shortId: start.shortId });
    },
  };
}
