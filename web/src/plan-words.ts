/** The words of the plain list's two lines about a house's plan and next step. Pure: the page's clock is passed in. */
import { oneLine } from "../../server/one-line.ts";
import { currentSpec, MAX_LABEL, planDone, type Next, type Plan, type SpecState } from "../../server/plan.ts";
import { isOldPhase } from "../../server/recommended.ts";
import { oldDays } from "./phase-words.ts";

const STATE_WORDS: Record<SpecState, string> = {
  todo: "not written",
  written: "spec written",
  building: "building",
  review: "PR open",
  merged: "merged",
  dropped: "dropped",
};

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
  if (specs.every((s) => s.state === undefined)) return { ...line, text: `· ${specs.length} ${specs.length === 1 ? "spec" : "specs"} · states unknown` };
  const current = currentSpec(plan)!;
  const spec = specs[current]!;
  return { ...line, text: `spec ${current + 1} of ${specs.length} · ${spec.name}`, state: spec.state ? STATE_WORDS[spec.state] : "state unknown" };
}

/** The next line of `next` at `now`: the label, the values in the file's order and the refused blanks; `old` as the file is. */
export function nextWords(next: Next, now: number): { text: string; old: boolean } {
  const parts = [oneLine(next.recipe, MAX_LABEL), ...Object.values(next.blanks ?? {}), ...(next.refused ?? []).map((blank) => `${blank} left for you`)];
  return { text: `next: ${parts.join(" · ")}`, old: isOldPhase(next.at, now) };
}
