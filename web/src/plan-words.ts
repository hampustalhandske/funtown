/** The words about a house's plan and next step: the plain list's two lines and the What next pane's list. Pure: the page's clock is passed in. */
import { oneLine } from "../../server/one-line.ts";
import { currentSpec, MAX_LABEL, planDone, type Next, type Plan, type SpecState } from "../../server/plan.ts";
import { isOldPhase } from "../../server/recommended.ts";
import { ageWords, oldDays } from "./phase-words.ts";

const STATE_WORDS: Record<SpecState, string> = {
  todo: "not written",
  written: "spec written",
  building: "building",
  review: "PR open",
  merged: "merged",
  dropped: "dropped",
};

/** A spec's state in words, for the plan line and the plan's list. */
const stateWords = (state: SpecState | undefined): string => (state ? STATE_WORDS[state] : "state unknown");

/** Where in `plan` the current spec stands: none when no spec has a known state, or none is left. */
export const knownCurrent = (plan: Plan): number | undefined => (plan.specs.every((s) => s.state === undefined) ? undefined : currentSpec(plan));

/**
 * The plan line: the plan's `name`, what follows it, the current spec's `state` words when the line names a spec, and a
 * `tail` for an old file. `inPlace` when the plan is neither old nor done, so the line stands for the heading's summary,
 * note and spec line.
 */
export type PlanWords = { name: string; text: string; state?: string; tail: string; inPlace: boolean };

/** The plan line of `plan` at the page's clock `now` (ms). */
export function planWords(plan: Plan, now: number): PlanWords {
  const { name, specs } = plan;
  const old = isOldPhase(plan.at, now);
  const done = planDone(plan);
  const line = { name, tail: old ? ` · old: ${oldDays(plan.at, now)} days` : "", inPlace: !old && !done };
  if (done) {
    const ended = (["merged", "dropped"] as const).flatMap((state) => {
      const n = specs.filter((s) => s.state === state).length;
      return n ? [`${n} ${state}`] : [];
    });
    return { ...line, text: `· done: ${ended.join(", ")}` };
  }
  const current = knownCurrent(plan);
  if (current === undefined) return { ...line, text: `· ${specs.length} ${specs.length === 1 ? "spec" : "specs"} · states unknown` };
  const spec = specs[current]!;
  return { ...line, text: `spec ${current + 1} of ${specs.length} · ${spec.name}`, state: stateWords(spec.state) };
}

/**
 * One spec in the plan's list: its place from 1, its name, its state in words and the chip's colour. `current` marks the
 * spec the plan is at, which `tag` says in words; `ended` is a spec that is merged or dropped.
 */
export type PlanRow = { number: number; name: string; state: string; chip: "amber" | "blue" | "green" | "grey"; current: boolean; tag?: "now" | "last known"; ended?: "merged" | "dropped" };

/** The chip of a spec that is not the current one in a fresh file. */
const CHIPS: Record<SpecState, PlanRow["chip"]> = { todo: "grey", written: "blue", building: "blue", review: "blue", merged: "green", dropped: "grey" };

/**
 * The plan's list in `project` at `now`: a row per spec in the file's order, and `from`, which says how old the file is.
 * No spec is current when none has a known state, or none is left. An `old` file has grey chips only.
 */
export function planList(plan: Plan, project: string, now: number): { old: boolean; rows: PlanRow[]; from: string } {
  const old = isOldPhase(plan.at, now);
  const at = knownCurrent(plan);
  const rows = plan.specs.map(({ name, state }, i): PlanRow => {
    const current = i === at;
    const chip = old || !state ? "grey" : current ? "amber" : CHIPS[state];
    return {
      number: i + 1, name, state: stateWords(state), chip, current,
      ...(current && { tag: old ? "last known" : "now" }),
      ...((state === "merged" || state === "dropped") && { ended: state }),
    };
  });
  const age = old ? `old: ${oldDays(plan.at, now)} days` : `written ${ageWords(plan.at, now)}`;
  return { old, rows, from: `From ${project}'s phase file, ${age}.` };
}

/** The next line of `next` at `now`: the label, the values in the file's order and the refused blanks; `old` as the file is. */
export function nextWords(next: Next, now: number): { text: string; old: boolean } {
  const parts = [oneLine(next.recipe, MAX_LABEL), ...Object.values(next.blanks ?? {}), ...(next.refused ?? []).map((blank) => `${blank} left for you`)];
  return { text: `next: ${parts.join(" · ")}`, old: isOldPhase(next.at, now) };
}
