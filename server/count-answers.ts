import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Line } from "./holds.ts";

/**
 * `npm run count-answers`: how GOAL.md's 90% test stands. Reads the answers log
 * (`FUNTOWN_ANSWERS`, default `~/.funtown/answers.jsonl`) and prints to the terminal; it writes
 * nothing, sends nothing and needs no server.
 *
 * The rule: an ask is Funtown's when `by` is `funtown`, or `terminal` on a background session or
 * on a line with no `session` (typed in Funtown's own terminal for a lead). It is a miss when
 * `by` is `terminal` on a terminal session, `elsewhere`, or `unshown` with a reason other than
 * `terminal-only`. `unshown` with `terminal-only`, and `dropped`, are left out and printed beside.
 * The share is Funtown's over Funtown's plus the misses, cut to one decimal and never rounded up,
 * and 90% is judged on the whole numbers. The days are the five latest local calendar days with
 * an ask (the day it was asked; a line without `asked` counts on the day it closed), or with
 * `--from <yyyy-mm-dd>` the first five from that day on; with fewer than five the test is not
 * judged. `funtown` means sent, not taken: an answer sent in the instant the terminal answered
 * is logged as Funtown's.
 */

const DAYS = 5;
const BYS = ["funtown", "terminal", "elsewhere", "unshown", "dropped"];

/** One counted day: its asks split into Funtown's, the misses and those left out. */
type Day = { day: string; funtown: number; misses: number; leftOut: number };

export type Count = {
  /** The counted days, oldest first. */
  days: Day[];
  funtown: number;
  misses: number;
  /** Funtown's asks that were answers typed in Funtown's own terminal. */
  ownTerminal: number;
  /** Asks closed without an answer. */
  dropped: number;
  /** Asks of terminal-only sessions and how many sessions they came from. */
  terminalOnly: { asks: number; sessions: number };
  /** Every ask of the counted days, left-out ones included. */
  allAsks: number;
  /** Lines that were not JSON or had no time, and lines with a `by` the table doesn't know. */
  unreadable: number;
  unknownBy: number;
};

/** The local calendar day of a time, `yyyy-mm-dd`. */
function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Counts the log's text; `from` (`yyyy-mm-dd`) starts the five days at that day instead of ending them at the latest. */
export function count(text: string, from?: string): Count {
  let unreadable = 0;
  let unknownBy = 0;
  const lines: (Partial<Line> & { by: string; day: string })[] = [];
  for (const raw of text.split("\n")) {
    if (raw.trim() === "") continue;
    let line: unknown;
    try {
      line = JSON.parse(raw);
    } catch {
      unreadable++;
      continue;
    }
    const l = line as Partial<Line> | null;
    const when = typeof l?.asked === "number" ? l.asked : l?.at;
    if (typeof l !== "object" || l === null || typeof when !== "number" || !Number.isFinite(when) || typeof l.by !== "string") {
      unreadable++;
    } else if (!BYS.includes(l.by)) {
      unknownBy++;
    } else {
      lines.push({ ...l, by: l.by, day: dayOf(when) });
    }
  }

  const allDays = [...new Set(lines.map((l) => l.day))].sort();
  const chosen = from === undefined ? allDays.slice(-DAYS) : allDays.filter((d) => d >= from).slice(0, DAYS);
  const days: Day[] = chosen.map((d) => ({ day: d, funtown: 0, misses: 0, leftOut: 0 }));
  const c: Count = { days, funtown: 0, misses: 0, ownTerminal: 0, dropped: 0, terminalOnly: { asks: 0, sessions: 0 }, allAsks: 0, unreadable, unknownBy };
  const terminalOnlySessions = new Set<string | undefined>();

  for (const l of lines) {
    const slot = days.find((d) => d.day === l.day);
    if (!slot) continue;
    c.allAsks++;
    const own = l.by === "terminal" && l.session !== "terminal";
    if (l.by === "funtown" || own) {
      slot.funtown++;
      c.funtown++;
      if (own) c.ownTerminal++;
    } else if (l.by === "dropped") {
      slot.leftOut++;
      c.dropped++;
    } else if (l.by === "unshown" && l.reason === "terminal-only") {
      slot.leftOut++;
      c.terminalOnly.asks++;
      terminalOnlySessions.add(l.lead);
    } else {
      slot.misses++;
      c.misses++;
    }
  }
  c.terminalOnly.sessions = terminalOnlySessions.size;
  return c;
}

/** `n` of `total` as a percentage cut to one decimal, never rounded up (whole-number maths, so 89.96 reads 89.9). */
function percent(n: number, total: number): string {
  return `${(Math.floor((n * 1000) / total) / 10).toFixed(1)}%`;
}

/** A share and its two numbers, or "nothing to count" when there is nothing to divide. */
function shareWords(funtown: number, misses: number): string {
  return funtown + misses === 0 ? "nothing to count" : `${percent(funtown, funtown + misses)} (Funtown's ${funtown}, misses ${misses})`;
}

/** The lines the count prints: each day, the total and the test's verdict, then the left-out asks beside. */
export function report(c: Count): string[] {
  const out = c.days.map((d) => `${d.day}  ${shareWords(d.funtown, d.misses)}`);
  const days = `over ${c.days.length} of ${DAYS} working days`;
  const divisible = c.funtown + c.misses > 0;
  const verdict = c.days.length < DAYS ? " Not judged." : !divisible ? "" : c.funtown * 100 >= (c.funtown + c.misses) * 90 ? " Test met." : " Test not met.";
  out.push(`Total: ${shareWords(c.funtown, c.misses)} ${days}.${verdict}`);
  out.push(`Typed in Funtown's own terminal, counted in Funtown's: ${c.ownTerminal}`);
  out.push(`Closed without an answer, left out: ${c.dropped}`);
  const only = c.terminalOnly;
  out.push(
    c.allAsks === 0
      ? "Terminal-only sessions' asks, left out: nothing to count"
      : `Terminal-only sessions' asks, left out: ${only.asks} of ${c.allAsks} asks (${percent(only.asks, c.allAsks)}), from ${only.sessions} session${only.sessions === 1 ? "" : "s"}`,
  );
  out.push(`Lines left out of the count: ${c.unreadable} unreadable, ${c.unknownBy} with a by it doesn't know`);
  return out;
}

/** Runs the command on its arguments and the log's path: the lines to print, or one error line and exit code 1. */
export function run(args: string[], logPath: string): { lines: string[]; error?: string; code: number } {
  const fail = (error: string) => ({ lines: [], error: `count-answers: ${error}`, code: 1 });
  let from: string | undefined;
  if (args.length > 0) {
    const [flag, date] = args;
    if (flag !== "--from" || args.length > 2) return fail(`unknown arguments, only --from <yyyy-mm-dd> is taken`);
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
    if (!parts || dayOf(new Date(+parts[1], +parts[2] - 1, +parts[3]).getTime()) !== date) {
      return fail(`--from wants a date like 2026-12-08, got ${date ?? "nothing"}`);
    }
    from = date;
  }
  let text: string;
  try {
    text = readFileSync(logPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return fail(`no answers log at ${logPath}`);
  }
  return { lines: report(count(text, from)), code: 0 };
}

if (import.meta.main) {
  const result = run(process.argv.slice(2), process.env.FUNTOWN_ANSWERS ?? join(homedir(), ".funtown", "answers.jsonl"));
  if (result.error) console.error(result.error);
  else console.log(result.lines.join("\n"));
  process.exitCode = result.code;
}
